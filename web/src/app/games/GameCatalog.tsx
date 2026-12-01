"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

export type CatalogGame = {
  id: string; slug: string; title: string; shortDescription: string;
  category: string; ageRating: string; learningObjectives: string[];
};

export default function GameCatalog({ games }: { games: CatalogGame[] }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const categories = useMemo(() => ["all", ...Array.from(new Set(games.map((game) => game.category))).sort()], [games]);
  const filtered = useMemo(() => games.filter((game) => {
    const text = [game.title, game.shortDescription, game.category, ...game.learningObjectives].join(" ").toLowerCase();
    return (category === "all" || game.category === category) && text.includes(query.trim().toLowerCase());
  }), [games, query, category]);

  return <section className="catalog-section">
    <div className="catalog-controls">
      <label className="catalog-search"><span className="sr-only">Search games</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search games, topics or skills…" /></label>
      <label className="catalog-category"><span className="sr-only">Filter by category</span><select value={category} onChange={(event) => setCategory(event.target.value)}>{categories.map((item) => <option key={item} value={item}>{item === "all" ? "All categories" : item}</option>)}</select></label>
      <span className="catalog-count">{filtered.length} games</span>
    </div>
    {filtered.length ? <div className="catalog-grid">{filtered.map((game, index) => <article className="catalog-card" key={game.id}>
      <div className="catalog-art"><span>{String(index + 1).padStart(2, "0")}</span><strong>{game.category.slice(0, 1).toUpperCase()}</strong><small>{game.category}</small></div>
      <div className="catalog-card-content"><div className="catalog-card-meta"><span>{game.category}</span><span>{game.ageRating}</span></div><h2>{game.title}</h2><p>{game.shortDescription || "A curated GAME9K browser game."}</p>
        {game.learningObjectives.length > 0 ? <div className="objective-tags">{game.learningObjectives.slice(0, 2).map((objective) => <span key={objective}>{objective}</span>)}</div> : null}
        <Link className="button primary" href={"/games/" + game.slug}>View game <span>→</span></Link>
      </div>
    </article>)}</div> : <div className="catalog-empty"><span className="empty-mark">9K</span><h2>No games found</h2><p>Try another keyword or category. New reviewed games will appear here.</p></div>}
  </section>;
}
