import Link from 'next/link';
import Image from 'next/image';
import Navbar from '../../components/Navbar';
import PageTransition from '../../components/PageTransition';
import { getSortedPosts, safeParseDate } from '../../lib/content';
import { siteConfig } from '../../siteConfig';

export const metadata = {
  title: '文章归档 | ' + siteConfig.title,
  description: '全部文章按年份归档，可按标签筛选。',
};

export default async function PostsArchive({
  searchParams,
}: {
  searchParams: Promise<{ tag?: string }>;
}) {
  const { tag } = await searchParams;
  const allPosts = getSortedPosts();
  const allTags = Array.from(new Set(allPosts.flatMap((p) => p.tags))).sort();
  const posts = tag ? allPosts.filter((p) => p.tags.includes(tag)) : allPosts;

  const byYear = new Map<string, typeof posts>();
  for (const post of posts) {
    const year = String(safeParseDate(post.date).getFullYear() || '未知年份');
    byYear.set(year, [...(byYear.get(year) ?? []), post]);
  }
  const years = Array.from(byYear.keys()).sort((a, b) => b.localeCompare(a));

  return (
    <div className="min-h-screen relative pb-20">
      <Navbar />
      <PageTransition>
        <main className="w-[95%] md:w-[90%] max-w-4xl mx-auto mt-24 md:mt-28 relative z-10">
          <header className="glass px-6 py-8 md:px-10 mb-6">
            <h1 className="text-3xl md:text-4xl font-black text-slate-900 dark:text-white tracking-tight">文章归档</h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              共 {allPosts.length} 篇{tag ? `，标签「${tag}」下 ${posts.length} 篇` : ''}
            </p>
            <nav aria-label="按标签筛选" className="mt-5 flex flex-wrap gap-2">
              <Link
                href="/posts"
                className={`flex min-h-11 items-center rounded-full px-4 text-sm font-bold transition-colors ${!tag ? 'bg-teal-400/80 text-white shadow' : 'bg-white/30 text-slate-700 hover:bg-white/50 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/20'}`}
              >
                全部
              </Link>
              {allTags.map((t) => (
                <Link
                  key={t}
                  href={`/posts?tag=${encodeURIComponent(t)}`}
                  className={`flex min-h-11 items-center rounded-full px-4 text-sm font-bold transition-colors ${tag === t ? 'bg-teal-400/80 text-white shadow' : 'bg-white/30 text-slate-700 hover:bg-white/50 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/20'}`}
                >
                  #{t}
                </Link>
              ))}
            </nav>
          </header>

          {posts.length === 0 && (
            <p className="glass px-6 py-10 text-center text-slate-600 dark:text-slate-300">这个标签下还没有文章。</p>
          )}

          {years.map((year) => (
            <section key={year} aria-label={`${year} 年的文章`} className="mb-8">
              <h2 className="mb-3 px-2 text-xl font-black text-slate-800 dark:text-white tabular-nums">{year}</h2>
              <div className="glass divide-y divide-white/30 dark:divide-white/10 overflow-hidden">
                {byYear.get(year)!.map((post) => (
                  <Link
                    key={post.slug}
                    href={`/posts/${post.slug}`}
                    className="group flex min-h-11 items-center gap-4 px-4 py-3 transition-colors hover:bg-white/30 dark:hover:bg-white/10 md:px-6"
                  >
                    <span className="relative hidden h-14 w-20 shrink-0 overflow-hidden rounded-xl sm:block">
                      <Image src={post.cover} alt="" fill sizes="80px" className="object-cover transition-transform duration-500 group-hover:scale-105" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold text-slate-800 group-hover:text-sky-700 dark:text-slate-100 dark:group-hover:text-teal-300">
                        {post.title}
                      </span>
                      {post.description && (
                        <span className="mt-0.5 block truncate text-sm text-slate-500 dark:text-slate-400">{post.description}</span>
                      )}
                      {post.tags.length > 0 && (
                        <span className="mt-1 flex flex-wrap gap-1.5">
                          {post.tags.map((t) => (
                            <span key={t} className="rounded-full bg-teal-400/15 px-2 py-0.5 text-xs font-bold text-teal-700 dark:text-teal-300">#{t}</span>
                          ))}
                        </span>
                      )}
                    </span>
                    <time className="shrink-0 text-sm font-medium text-slate-500 dark:text-slate-400 tabular-nums">{post.formattedDate}</time>
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </main>
      </PageTransition>
    </div>
  );
}
