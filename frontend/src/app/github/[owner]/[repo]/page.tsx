import { notFound, permanentRedirect } from "next/navigation";
import { repositoryUrl } from "@/lib/github";

export default async function RepositoryPage({params}: {params: Promise<{owner: string; repo: string}>}) {
  const {owner, repo} = await params;
  const url = repositoryUrl(`${owner}/${repo}`);
  if (!url) notFound();
  permanentRedirect(url);
}
