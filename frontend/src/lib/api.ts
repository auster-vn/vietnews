export async function readApi<T>(path: string, seconds: number): Promise<T | null> {
  const base = process.env.VIETNEWS_API_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
  try {
    const response = await fetch(new URL(path, base), {
      next: { revalidate: seconds }, signal: AbortSignal.timeout(20000),
    });
    if (response.ok) return await response.json();
    console.error("Reader API", response.status, path);
  } catch (error) {
    console.error("Reader API unavailable", error);
  }
  return null;
}
