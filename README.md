# VietNews

VietNews là ứng dụng đọc nhanh tin Việt Nam và quốc tế. Mỗi màn hình hiển thị một bài với ảnh giữ nguyên tỉ lệ, tiêu đề, phần tóm tắt và liên kết tới báo nguồn. Người đọc có thể chọn báo, vuốt để chuyển tin và đọc bản dịch tiếng Việt của các bài quốc tế.

[Đọc Báo Việt](https://vietnews-seven.vercel.app/) · [Đọc tin Thế giới](https://vietnews-seven.vercel.app/?language=en) · [GitHub Trending](https://vietnews-seven.vercel.app/github) · [Tài liệu API](https://vietnews-m6tg.onrender.com/docs) · [Trạng thái pipeline](https://vietnews-m6tg.onrender.com/api/pipeline/status)

[Chạy cục bộ](#chạy-cục-bộ) · [Pipeline dữ liệu](#pipeline-dữ-liệu) · [API](#api) · [Triển khai và vận hành](#triển-khai-và-vận-hành) · [Kiểm thử](#kiểm-thử)

## Đọc tin

| Kênh | Nguồn có thể chọn | Giá trị tham số `source` |
| --- | --- | --- |
| Báo Việt | VietnamPlus, VnExpress, Tuổi Trẻ | `vietnamplus`, `vnexpress`, `tuoitre` |
| Thế giới (tiếng Anh) | BBC News, DW | `bbc`, `dw` |

- **Chuyển bài.** Vuốt trái để đọc tin tiếp, vuốt phải để quay lại. Trên màn hình rộng có chuột, bấm mũi tên cạnh ô chọn nguồn. Bạn cũng có thể dùng phím ←/→ hoặc chuyển bài trong menu tùy chọn trên điện thoại. Địa chỉ trang cập nhật theo từng bài để có thể chia sẻ đúng tin.
- **Tìm và lọc.** Chọn kênh và nguồn báo trước. Bộ lọc chuyên mục và tìm kiếm áp dụng trên nhóm tối đa 100 bài đã tải. Chuyển giữa các bài trong nhóm diễn ra ngay trên thiết bị.
- **Dịch tin quốc tế.** Chọn **Dịch sang tiếng Việt** để dịch tiêu đề và tóm tắt. VietNews ghi nhớ ngôn ngữ khi chuyển bài. Chọn **Đọc bản dịch** để đọc phần nội dung đã thu thập ngay trong ứng dụng. Các đoạn được dịch khi cuộn đến. Người đọc có thể chuyển về tiếng Anh hoặc mở bài gốc.
- **Tạo ảnh bản tin.** Dán liên kết một bài VietnamPlus để tạo ảnh PNG có tiêu đề và phần tóm tắt. [Mở công cụ tạo ảnh](https://vietnews-seven.vercel.app/cong-cu)

Bản dịch ưu tiên gói Anh–Việt trên thiết bị. Trình duyệt hỗ trợ sẽ hiển thị tùy chọn tải gói trong menu. Khi cần dịch trực tuyến, ứng dụng gửi phần văn bản đang đọc và các đoạn kế tiếp đến MyMemory. Bản dịch được lưu đệm trong phiên của tab. Nếu dịch vụ hết hạn mức hoặc báo nguồn chỉ cung cấp phần giới thiệu, người đọc vẫn có thể mở bài gốc. [Hạn mức của MyMemory](https://mymemory.translated.net/doc/usagelimits.php)

### GitHub Trending

Mở **GitHub** để xem bảng xếp hạng ngày, tháng hoặc năm. Bấm vào một dòng để mở hồ sơ repo. Nút quay về đưa bạn đến đúng dòng trong bảng của kỳ đã chọn. Chọn **Xem từng repo** nếu muốn vuốt trái/phải giữa các thẻ hoặc chuyển nhanh bằng ô **Hạng**. Mỗi thẻ có ảnh chủ sở hữu, mô tả, ngôn ngữ chính, số sao và lượt fork. **Chi tiết repo** mở lịch sử thứ hạng đã quan sát, thông tin dự án và liên kết README.

| Kỳ | Cách xếp hạng |
| --- | --- |
| Ngày và tháng | Giữ thứ tự trên bảng Trending toàn cầu của GitHub tại lần thu thập thành công gần nhất. Số sao tăng trong kỳ lấy trực tiếp từ bảng tương ứng. |
| Năm | Top 100 repo theo số ngày UTC riêng biệt có mặt trong bảng ngày trong 365 ngày gần nhất. Khi bằng nhau, ưu tiên hạng tốt nhất đã ghi nhận, rồi tên đầy đủ của repo. Giao diện hiển thị số ngày thực tế có dữ liệu trên 365. |

Backend lấy hai trang Trending khi khởi động và mỗi ba giờ. Cron hiện có cũng kích hoạt bước này khi dữ liệu đến hạn. HTML gốc đi vào Bronze, các lần quan sát theo ngày vào `silver.github_trends` trên PostgreSQL hoặc SQLite cục bộ. Lỗi từ GitHub giữ lại bảng đã lưu. Lịch sử bắt đầu từ lần thu thập thành công đầu tiên. [Nguồn bảng xếp hạng](https://github.com/trending) · [Mã thu thập](backend/src/etl/github_trends.py)

## Chạy cục bộ

Dùng **Python 3.12**, **uv**, **Node.js 22.13 trở lên trong nhánh 22.x** và **npm**. Cấu hình mặc định lưu bài viết trong `vietnews.json`, lưu dữ liệu thô trong `vietnews.json.bronze.sqlite3` và ghi ảnh PNG vào `frontend/public/uploads/`. Có thể chạy trình đọc và tạo ảnh bằng dữ liệu cục bộ ngay sau khi cài đặt.

**1. Lấy mã nguồn và cài các thành phần.** Chạy các lệnh sau trong terminal. Những lệnh ở các phần tiếp theo đều bắt đầu từ thư mục gốc `vietnews/`.

```bash
git clone https://github.com/auster-vn/vietnews.git
cd vietnews
uv sync --project backend --frozen
npm --prefix renderer ci
npm --prefix renderer run build
npm --prefix frontend ci
```

**2. Khởi động API.** Mở terminal thứ nhất. Bộ lập lịch bắt đầu lấy RSS khi API khởi động, nên lần chạy đầu có thể cần một lúc mới có tin.

```bash
uv run --project backend python -m uvicorn backend.src.api.main:app --port 8000
```

**3. Khởi động giao diện.** Mở terminal thứ hai ở thư mục gốc.

```bash
npm --prefix frontend run dev
```

Mở [trình đọc cục bộ](http://localhost:3000). Để kiểm tra lượt thu thập đầu tiên, xem [trạng thái pipeline](http://localhost:8000/api/pipeline/status). Trường `gold.reader_cards` cho biết số tin hiện đủ điều kiện hiển thị.

## Pipeline dữ liệu

```mermaid
flowchart TD
    P["RSS và trang bài viết"] --> B["Bronze · bản gốc"]
    B --> S["Silver · bài chuẩn hóa"]
    S --> G["Gold · thẻ tin"]
    S --> R["Bộ tạo ảnh PNG"]
    R -->|"URL ảnh đã tạo"| S
    G --> A["FastAPI"]
    S -->|"Nội dung chi tiết"| A
    A --> F["Trình đọc Next.js"]
```

| Lớp | Dữ liệu | Cách xử lý |
| --- | --- | --- |
| **Bronze** | `bronze.inputs` lưu RSS và HTML gốc đã nén cùng nguồn, URL, thời điểm lấy và SHA-256. | Ghi RSS trước khi phân tích. Hai lần lấy liên tiếp cùng nguồn, cùng nội dung và cùng giới hạn dùng chung một bản ghi. RSS lỗi được đánh dấu `rejected`. |
| **Silver** | `silver.articles` là view trên `public.articles`, bảng mà API và bộ tạo ảnh cùng sử dụng. | Chuẩn hóa URL, tiêu đề, thời gian xuất bản và chuyên mục. Cập nhật bài trùng URL với cùng UUID. Bước đọc trang báo bổ sung đoạn dẫn, nội dung và ảnh gốc. |
| **Gold** | `gold.reader_cards` là view phục vụ các bài có tiêu đề, xuất bản trong ba ngày gần nhất. | Ưu tiên đoạn dẫn và ảnh từ trang bài viết, sau đó dùng dữ liệu RSS. Ảnh PNG do VietNews tạo là phương án dự phòng tiếp theo. |

Với PostgreSQL, việc cập nhật Silver và đánh dấu RSS đã xử lý diễn ra trong cùng một giao dịch. Nếu tiến trình dừng giữa chừng, lượt tiếp theo tiếp tục từ trạng thái `pending`. Mỗi lượt thu thập dọn các bản Bronze quá ba ngày đã xử lý, bị từ chối hoặc đã lưu trữ. Các bản đang chờ vẫn được giữ để thử lại. [Mã pipeline](backend/src/etl/pipeline.py) · [Định nghĩa ba lớp](backend/src/db/medallion.sql)

Bộ tạo ảnh dùng Satori và resvg để dựng PNG. Mỗi lượt chạy theo lô chọn tối đa năm bài chưa có ảnh đồ họa, với `hot_score >= 60`. Ở chế độ PostgreSQL, ảnh được tải lên Cloudinary và URL được ghi lại vào bài. [Mã bộ tạo ảnh](renderer/src/cloudinary_uploader.ts)

## API

Tất cả đường dẫn trong bảng đều tính từ địa chỉ backend. FastAPI cung cấp giao diện thử yêu cầu và đặc tả máy đọc được. [Swagger UI](https://vietnews-m6tg.onrender.com/docs) · [OpenAPI JSON](https://vietnews-m6tg.onrender.com/openapi.json)

| Phương thức và đường dẫn | Công dụng |
| --- | --- |
| `GET /api/github/trending?period=day` | Chấp nhận `day`, `month` hoặc `year`. Lấy các repo theo hạng, thời điểm cập nhật và số ngày có dữ liệu của bảng năm. |
| `GET /api/github/repos/{owner}/{repo}` | Xem thông tin đã thu thập, số ngày xuất hiện và tối đa bảy hạng ngày gần nhất của repo. |
| `GET /health` | Kiểm tra tiến trình API có phản hồi. |
| `GET /api/sources` | Trả về tên báo, mã nguồn và ngôn ngữ. |
| `GET /api/articles` | Đọc thẻ tin Gold. Hỗ trợ `language`, `source`, `category`, `hot`, `limit` (1–100, mặc định 20) và `around` (UUID của bài cần mở). |
| `GET /api/articles/{article_id}/reader` | Lấy đoạn dẫn, ảnh và các đoạn nội dung. Trả `404` khi thiếu bài, hoặc `503` nếu cần lấy từ báo nguồn nhưng nguồn tạm thời không phản hồi. |
| `GET /api/banner` | Lấy tối đa năm bài đã có ảnh đồ họa và xuất bản trong 24 giờ gần nhất, ưu tiên điểm nóng cao. |
| `GET /api/pipeline/status` | Xem số bản Bronze và lần lấy gần nhất theo nguồn, loại, trạng thái, cùng tổng số bài Silver và thẻ Gold. |
| `GET` hoặc `POST /internal/crawl` | Xác thực cron, khởi chạy thu thập và tạo ảnh ở luồng nền. |
| `POST /api/articles/crawl-now` | Nhận JSON `{"url":"…"}` chứa URL một bài VietnamPlus và trả về bản ghi sau bước tạo ảnh. |
| `POST /api/articles/crawl-hot-now` | Làm mới RSS, trả tối đa 50 bài mới nhất và tiếp tục lấy chi tiết, tạo ảnh ở nền. |
| `POST /api/articles/cleanup` | Xóa bài cũ hơn `days` ngày, mặc định 3, tối thiểu 1. |

Lệnh sau lấy ba tin mới nhất từ BBC trong môi trường cục bộ.

```bash
curl -fsS 'http://localhost:8000/api/articles?language=en&source=bbc&limit=3'
```

## Triển khai và vận hành

Triển khai **backend và bộ tạo ảnh** trên Render bằng [Dockerfile ở thư mục gốc](Dockerfile). Container chạy migration PostgreSQL rồi mở API trên cổng `8000`. Triển khai **giao diện Next.js** trên Vercel với Root Directory là `frontend`. [Mã giao diện](frontend/src/app) · [Mã API](backend/src/api/main.py)

| Biến môi trường | Đặt ở đâu | Khi nào dùng |
| --- | --- | --- |
| `NEON_DATABASE_URL` | Backend và bộ tạo ảnh trên Render | Chuỗi kết nối PostgreSQL để lưu dữ liệu bền vững. Để trống khi dùng kho JSON cục bộ. |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Backend và bộ tạo ảnh trên Render | Bộ tạo ảnh dùng cả ba giá trị để xuất bản PNG ở chế độ PostgreSQL. |
| `INTERNAL_CRON_SECRET` | Backend trên Render và dịch vụ gọi cron | Giá trị đối chiếu với header `X-Cron-Token` của `/internal/crawl`. |
| `NEXT_PUBLIC_API_URL` | Frontend trên Vercel | URL backend truy cập được từ trình duyệt. Công cụ `/cong-cu` sử dụng biến này. Trình đọc cũng dùng giá trị này nếu chưa có `VIETNEWS_API_URL`. |
| `VIETNEWS_API_URL` | Phía máy chủ Next.js trên Vercel | Tùy chọn ghi đè URL mà máy chủ dùng để lấy tin. Mặc định cuối cùng là `http://localhost:8000`. |

Khi phát triển với PostgreSQL, đặt cấu hình backend trong `.env` ở thư mục gốc và cấu hình Next.js trong `frontend/.env.local`. Chạy migration trước khi khởi động API.

```bash
uv run --project backend python -m backend.src.db.migrations
```

### Lịch thu thập và cron bên ngoài

| Tác nhân | Thời điểm | Công việc |
| --- | --- | --- |
| APScheduler trong backend | Khi khởi động và mỗi 20 phút | Lấy RSS của năm nguồn, sau đó bổ sung nội dung và ảnh cho các bài đang chờ. |
| APScheduler trong backend | Mỗi 6 giờ | Dọn bài cũ, chạy ETL và gọi bộ tạo ảnh. |
| Dịch vụ cron bên ngoài | Theo lịch người vận hành cấu hình | Gọi `/internal/crawl` để kích hoạt tác vụ dọn bài, ETL và tạo ảnh. |
| GitHub Actions | Theo biểu thức `*/10 * * * *` | Gửi yêu cầu tới `/health` và trang chủ để kiểm tra phản hồi. [Workflow Keep Alive](.github/workflows/keep_alive.yml) |

Để gọi cron từ shell, đặt `VIETNEWS_BACKEND_URL` thành địa chỉ backend và xuất giá trị `INTERNAL_CRON_SECRET` tương ứng trước khi chạy lệnh sau.

```bash
curl -fsS -X POST -H "X-Cron-Token: ${INTERNAL_CRON_SECRET}" "${VIETNEWS_BACKEND_URL}/internal/crawl"
```

Phản hồi `200 {"status":"ok"}` xác nhận API đã nhận tác vụ. Theo dõi kết quả qua `/api/pipeline/status` và log của backend. Mã `401` cho biết secret trên backend chưa được đặt hoặc token gửi tới không khớp. Các cron đã cấu hình với tham số `token` hoặc `secret` cũng được hỗ trợ. Việc xác thực bằng token hiện áp dụng cho `/internal/crawl`. Ba route `POST /api/articles/…` trong bảng API có thể được gọi trực tiếp.

### Xử lý lại một bản RSS đã lưu

Trong PostgreSQL, lấy ID của một bản RSS từ Bronze. Truy vấn sau liệt kê năm bản gần nhất.

```sql
SELECT id, source, state, to_timestamp(captured_at) AS captured
FROM bronze.inputs
WHERE kind = 'feed'
ORDER BY captured_at DESC
LIMIT 5;
```

Đặt `SNAPSHOT_ID` bằng ID vừa chọn. Lệnh sau đọc chuỗi kết nối PostgreSQL từ `.env`.

```bash
uv run --project backend --env-file .env python -m backend.src.etl.replay "${SNAPSHOT_ID}"
```

Lệnh đọc lại RSS đã lưu và cập nhật Silver, đồng thời giữ các chỉnh sửa nguồn mới hơn. Ở chế độ cục bộ, dùng bảng `inputs` trong `vietnews.json.bronze.sqlite3` để tra ID rồi chạy cùng lệnh, bỏ tùy chọn `--env-file .env`.

## Kiểm thử

Sau bước cài đặt, chạy bộ kiểm thử và build giao diện từ thư mục gốc.

```bash
uv run --project backend python -m pytest backend/tests -q
npm --prefix renderer test
npm --prefix frontend test
npm --prefix frontend run build
```

Bộ kiểm thử backend bao gồm thu thập RSS, chuẩn hóa, phục hồi và xử lý lại dữ liệu. Đặt `VIETNEWS_TEST_DATABASE_URL` trỏ tới một cơ sở dữ liệu PostgreSQL riêng cho kiểm thử để chạy cả bài test migration và luồng Bronze → Silver → Gold trên PostgreSQL. GitHub Actions thực hiện bước này với PostgreSQL 16 và chạy Vitest cho cả giao diện lẫn bộ tạo ảnh. [Workflow CI](.github/workflows/ci.yml)

Khi API và giao diện đã khởi động, chạy kiểm tra nhanh danh sách tin, banner và trang chủ. Có thể truyền lần lượt URL backend và frontend để kiểm tra một bản triển khai khác.

```bash
bash scripts/smoke_test.sh http://localhost:8000 http://localhost:3000
```

### Bổ sung nguồn báo

1. Khai báo mã nguồn, tên hiển thị, ngôn ngữ, URL RSS và các tên miền bài viết trong `SOURCES`. [Danh mục nguồn](backend/src/scraper/feeds.py)
2. Khai báo bộ chọn HTML cho đoạn dẫn, thân bài và ảnh chính trong `LEAD`, `BODY` và `PHOTOS`. Nếu cần tối ưu ảnh qua Next.js, bổ sung tên miền CDN của báo. [Bộ đọc trang báo](backend/src/scraper/reader.py) · [Cấu hình tên miền ảnh](frontend/image-hosts.mjs)
3. Dùng mẫu RSS và HTML để kiểm tra URL chuẩn, ngày xuất bản, nội dung và ảnh. Chạy lại kiểm thử rồi xác nhận nguồn mới xuất hiện trong `GET /api/sources` và trả đúng bài khi lọc theo `source`. [Test RSS](backend/tests/test_feeds.py) · [Test nội dung bài](backend/tests/test_reader.py)

## Giấy phép

MIT.
