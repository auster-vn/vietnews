import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import Banner, { Article } from '../Banner';
import NewsFeed from '../NewsFeed';
import CrawlForm from '../CrawlForm';
import MainFeed from '../MainFeed';
import {filterStories, selectCard, storyBrief, type Filters, type Story} from '../../lib/reader';

const navigate = vi.fn();
function selectStory(articles: Story[], filters: Filters, id?: string) {
  const {matches, availableCategories} = filterStories(articles, filters);
  return {...selectCard(matches, filters, id), availableCategories};
}

const mockArticles: Article[] = [
  {
    id: '1',
    source_url: 'https://vietnamplus.vn/art1',
    title: 'Featured Hot Article Title',
    summary: 'This is the summary of the featured hot article.',
    category: 'chinh-tri',
    thumbnail_url: 'https://img.vietnamplus.vn/art1.jpg',
    rendered_image_url: 'https://res.cloudinary.com/demo/image/upload/v1/vietnews/art1.png',
    hot_score: 95,
    is_rendered: true,
    published_at: '2026-06-24T00:00:00+07:00'
  },
  {
    id: '2',
    source_url: 'https://vietnamplus.vn/art2',
    title: 'Second Article Title',
    summary: 'Summary 2.',
    category: 'kinh-te',
    thumbnail_url: 'https://img.vietnamplus.vn/art2.jpg',
    rendered_image_url: 'https://res.cloudinary.com/demo/image/upload/v1/vietnews/art2.png',
    hot_score: 80,
    is_rendered: true,
    published_at: '2026-06-24T00:05:00+07:00'
  }
];

describe('Frontend Components Tests', () => {
  it('should render Banner component with featured and side articles', () => {
    render(<Banner articles={mockArticles} />);
    
    // Assert featured article is rendered
    expect(screen.getByText('Featured Hot Article Title')).toBeDefined();
    expect(screen.getByText('This is the summary of the featured hot article.')).toBeDefined();
    expect(screen.getByText('CHÍNH TRỊ')).toBeDefined();
    
    // Assert side articles is rendered
    expect(screen.getByText('Second Article Title')).toBeDefined();
    expect(screen.getByText('KINH TẾ')).toBeDefined();
  });

  it('should render NewsFeed component grid of rendered images', () => {
    render(<NewsFeed articles={mockArticles} />);
    
    // Check main section header
    expect(screen.getByText('Bản tin đồ họa')).toBeDefined();
    
    // Check that anchor wrapper link points to source url
    const firstArticleCard = document.getElementById(`article-card-${mockArticles[0].id}`);
    expect(firstArticleCard).toBeDefined();
    expect(firstArticleCard?.getAttribute('href')).toBe(mockArticles[0].source_url);
    
    // Check that image src points to cloudinary
    const imgElement = firstArticleCard?.querySelector('img');
    expect(imgElement).toBeDefined();
    expect(imgElement?.getAttribute('src')).toContain(mockArticles[0].rendered_image_url);
  });

  it('should render CrawlForm with input and button', () => {
    render(<CrawlForm />);
    expect(screen.getByLabelText("Liên kết bài viết VietnamPlus")).toBeDefined();
    expect(screen.getByRole('button', { name: /Tạo ảnh PNG/i })).toBeDefined();
  });

  it('should show error when submitting invalid URL', async () => {
    render(<CrawlForm />);
    const input = screen.getByLabelText("Liên kết bài viết VietnamPlus");
    const button = screen.getByRole('button', { name: /Tạo ảnh PNG/i });

    fireEvent.change(input, { target: { value: 'https://invalid-domain.com/article' } });
    fireEvent.click(button);

    await waitFor(() => {
      expect(screen.getByText(/Hãy dán liên kết đến một bài viết/i)).toBeDefined();
    });
  });

  it('should call fetch and show crawled article image on success', async () => {
    const mockArticle = {
      id: 'mock-id-123',
      title: 'Bài viết crawl thành công',
      summary: 'Tóm tắt bài viết crawl.',
      category: 'xa-hoi',
      source_url: 'https://vietnamplus.vn/crawled-art',
      rendered_image_url: 'https://res.cloudinary.com/demo/image/upload/v1/vietnews/crawled.png',
      is_rendered: true,
      hot_score: 85,
      published_at: '2026-06-24T00:00:00+07:00'
    };

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => mockArticle
    });
    global.fetch = mockFetch;

    render(<CrawlForm />);
    const input = screen.getByLabelText("Liên kết bài viết VietnamPlus");
    const button = screen.getByRole('button', { name: /Tạo ảnh PNG/i });

    fireEvent.change(input, { target: { value: 'https://www.vietnamplus.vn/xa-hoi/crawled-art.vnp' } });
    fireEvent.click(button);

    // Should show loading status first
    expect(screen.getByText(/Đang tạo ảnh bản tin/i)).toBeDefined();

    // Wait for success and check that preview is rendered
    await waitFor(() => {
      expect(screen.getByText('Bài viết crawl thành công')).toBeDefined();
      const img = screen.getByAltText('Ảnh bản tin: Bài viết crawl thành công');
      expect(img.getAttribute('src')).toContain(mockArticle.rendered_image_url);
    });

    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/articles/crawl-now'),
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'Content-Type': 'application/json'
        }),
        body: JSON.stringify({ url: 'https://www.vietnamplus.vn/xa-hoi/crawled-art.vnp' })
      })
    );
  });

  it('keeps the link available for a retry when the API returns a story without a PNG', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({...mockArticles[0], rendered_image_url: null, is_rendered: false})));
    try {
      render(<CrawlForm/>);
      const input = screen.getByLabelText('Liên kết bài viết VietnamPlus') as HTMLInputElement;
      fireEvent.change(input, {target: {value: mockArticles[0].source_url}});
      fireEvent.click(screen.getByRole('button', {name: 'Tạo ảnh PNG'}));
      expect(await screen.findByText(/Ảnh PNG chưa sẵn sàng/)).toBeDefined();
      expect(input.value).toBe(mockArticles[0].source_url);
      expect(screen.queryByRole('button', {name: 'Sao chép liên kết ảnh'})).toBeNull();
    } finally { vi.unstubAllGlobals(); }
  });

  const sources = [
    { id: 'vietnamplus', name: 'VietnamPlus', language: 'vi' as const },
    { id: 'bbc', name: 'BBC News', language: 'en' as const },
    { id: 'dw', name: 'DW', language: 'en' as const },
  ];
  const english = mockArticles.map((item, i) => ({
    ...item, language: 'en' as const, source: i === 0 ? 'bbc' : 'dw',
  }));

  const filters: Filters = {language: 'en', source: '', category: '', q: ''};
  const prepared = english.map(story => ({...story, reader_intro: "Complete introduction", reader_image: "https://cdn.example.test/cover.jpg"}));

  it('renders the prepared briefing with a photo and an explicit link to the full story', () => {
    render(<MainFeed onNavigate={navigate} filters={filters} sources={sources} {...selectStory(prepared, filters)} failed={false}/>);
    expect(screen.getAllByRole('article')).toHaveLength(1);
    expect(screen.getByRole('heading', {name: english[0].title})).toBeDefined();
    expect(screen.getByRole('img').getAttribute('src')).toBe(prepared[0].reader_image);
    expect(screen.getByText(prepared[0].reader_intro)).toBeDefined();
    expect(screen.getByRole('link', {name: 'Đọc chi tiết'}).getAttribute('href')).toBe(english[0].source_url);
    expect(screen.queryByText(english[1].title)).toBeNull();
    const menu = screen.getByLabelText('Tùy chọn bản tin').closest('details')!;
    expect(menu.open).toBe(false);
    expect(menu.querySelector('a[rel="prev"]')).toBeNull();
    expect(menu.querySelector('a[rel="next"]')?.getAttribute('href')).toContain('story=2');
    expect(screen.getByRole('article').nextElementSibling).toBeNull();
    expect(screen.queryByText('Vuốt ngang')).toBeNull();
    expect(screen.queryByText(/^Tin \d+ \/ \d+$/)).toBeNull();
  });

  it('reserves arrow keys for an open menu and returns focus on Escape', () => {
    render(<MainFeed onNavigate={navigate} filters={filters} sources={sources} {...selectStory(prepared, filters)} failed={false}/>);
    navigate.mockClear();
    const summary = screen.getByLabelText('Tùy chọn bản tin');
    const menu = summary.closest('details')!;
    menu.open = true;
    fireEvent.keyDown(window, {key: 'ArrowRight'});
    expect(navigate).not.toHaveBeenCalled();
    fireEvent.keyDown(window, {key: 'Escape'});
    expect(menu.open).toBe(false);
    expect(document.activeElement).toBe(summary);
    menu.open = true;
    fireEvent.pointerDown(document.body);
    expect(menu.open).toBe(false);
    fireEvent.click(screen.getByRole('button', {name: 'Tin tiếp'}));
    expect(navigate).toHaveBeenCalledWith('/?language=en&story=2');
  });

  it('clears a fruitless search within the selected publisher', () => {
    const criteria = {...filters, q: 'unmatched', source: 'bbc'};
    render(<MainFeed onNavigate={navigate} filters={criteria} sources={sources} {...selectStory(prepared, criteria)} failed={false}/>);
    const fallback = screen.getByRole('status').querySelector('a');
    expect(fallback?.getAttribute('href')).toBe('/?language=en&source=bbc');
  });

  it('keeps complete sentences in the briefing and avoids repeating the headline', () => {
    const lead = 'Officials reopened the bridge this morning.';
    const longSentence = 'The announcement also covers ' + 'local districts and schools '.repeat(12) + '.';
    expect(storyBrief({...english[0], reader_intro: lead + ' ' + longSentence})).toBe(lead);
    expect(storyBrief({...english[0], reader_intro: english[0].title, summary: lead})).toBe(lead);
    const clipped = storyBrief({...english[0], reader_intro: longSentence, summary: ''});
    expect(clipped.length).toBeLessThanOrEqual(208);
    expect(longSentence.startsWith(clipped.slice(0, -1) + ' ')).toBe(true);
  });

  it('keeps navigation within the selected source, search and category', () => {
    const filtered = {...filters, source: 'dw', q: 'second', category: 'kinh-te'};
    const selected = selectStory(english, filtered, '1');
    expect(selected.story?.id).toBe('2');
    expect([selected.previousUrl, selected.nextUrl]).toEqual([null, null]);
    expect(selectStory(english, filters, '2').previousUrl).toContain('story=1');
  });

  it('swipes one story in either direction and leaves scrolling, zoom and links alone', () => {
    vi.stubGlobal('matchMedia', () => ({matches: true}));
    try {
      const stories = [...prepared, {...prepared[0], id: '3'}];
      render(<MainFeed onNavigate={navigate} filters={filters} sources={sources} {...selectStory(stories, filters, '2')} failed={false}/>);
      const article = screen.getByRole('article');
      navigate.mockClear();
      const point = (x: number, y: number) => ({identifier: 1, clientX: x, clientY: y});
      const swipe = (from: number, to: number, dy = 0, target = article) => {
        fireEvent.touchStart(target, {touches: [point(from, 140)]});
        fireEvent.touchMove(target, {touches: [point(to, 140 + dy)]});
        fireEvent.touchEnd(target, {touches: [], changedTouches: [point(to, 140 + dy)]});
      };
      swipe(260, 100);
      swipe(100, 260);
      swipe(180, 170);
      swipe(180, 100, 170);
      swipe(10, 200);
      swipe(260, 100, 0, screen.getByRole('link', {name: 'Đọc chi tiết'}));
      fireEvent.touchStart(article, {touches: [point(250, 140)]});
      fireEvent.touchStart(article, {touches: [point(250, 140), {...point(110, 150), identifier: 2}]});
      fireEvent.touchEnd(article, {touches: [], changedTouches: [point(80, 140)]});
      fireEvent.touchStart(article, {touches: [point(250, 140)]});
      fireEvent.touchCancel(article);
      fireEvent.touchEnd(article, {touches: [], changedTouches: [point(80, 140)]});
      expect(navigate.mock.calls).toEqual([['/?language=en&story=3'], ['/?language=en&story=1']]);
      fireEvent.keyDown(window, {key: 'ArrowRight'});
      expect(navigate).toHaveBeenCalledTimes(3);
      expect(navigate).toHaveBeenLastCalledWith('/?language=en&story=3');
    } finally { vi.unstubAllGlobals(); }
  });

  it('falls back to the feed photo and complete stored text when the publisher is unavailable', () => {
    render(<MainFeed onNavigate={navigate} filters={filters} sources={sources} {...selectStory(english, filters)} failed={false}/>);
    expect(screen.getByText(english[0].summary)).toBeDefined();
    const image = screen.getByRole('img');
    expect(new URL(image.getAttribute('src')!, 'http://localhost').searchParams.get('url')).toBe(english[0].thumbnail_url);
    fireEvent.error(image);
    expect(screen.getByRole('img').getAttribute('src')).toBe(english[0].thumbnail_url);
    fireEvent.error(screen.getByRole('img'));
    const rendered = screen.getByRole('img').getAttribute('src')!;
    expect(new URL(rendered, 'http://localhost').searchParams.get('url')).toBe(english[0].rendered_image_url);
  });
});
