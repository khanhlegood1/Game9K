import Link from "next/link";

const pillars = [
  { code: "01", name: "PLAY", title: "A curated universe of games", detail: "Discover reviewed educational games through editorial collections, not an unfiltered upload feed." },
  { code: "02", name: "LEARN", title: "Progress with purpose", detail: "Follow learning paths, practice skills and see the outcomes behind every game." },
  { code: "03", name: "KINSHIP", title: "Grow through community", detail: "Join learning circles and contribute to team challenges through verified curriculum progress." },
  { code: "04", name: "LOYALTY", title: "Earn progress, not empty points", detail: "XP, quests, streaks and badges are earned through validated learning activity." },
  { code: "05", name: "LAUNCHPAD", title: "Back the next version", detail: "Every project round is tied to a specific game version, scope and delivery milestones." },
  { code: "06", name: "KREATE", title: "Turn learning into a portfolio", detail: "Publish projects linked to measurable knowledge objectives and receive structured peer feedback." },
  { code: "07", name: "STUDIO", title: "Build in public, release with trust", detail: "Creators submit immutable builds, pass review and publish without overwriting the live version." }
];

export default function HomePage() {
  return (
    <main className="site-shell">
      <header className="topbar">
        <Link className="brand" href="/" aria-label="GAME9K home"><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link>
        <nav aria-label="Main navigation">
          <Link href="/games">PLAY</Link><Link href="/learn">LEARN</Link><Link href="/kinship">KINSHIP</Link><Link href="/showcase">KREATE</Link><Link href="/loyalty">LOYALTY</Link><Link href="/launchpad">LAUNCHPAD</Link><a href="#studio">STUDIO</a><Link href="/arena">ARENA</Link>
        </nav>
        <a className="sign-in" href="#join">Join GAME9K <span aria-hidden="true">↗</span></a>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">LEARN THROUGH PLAY · PLAY TO CREATE</p>
          <h1>Play smarter.<br/><span className="mint">Grow together.</span></h1>
          <p className="hero-description">A curated world of educational games where every play session can build knowledge, every achievement has meaning, and every great creator can grow version by version.</p>
          <div className="hero-actions"><Link className="button primary" href="/games">Explore games <span>→</span></Link><a className="button secondary" href="#studio">For creators</a></div>
          <div className="culture"><span>K1 · KNOW</span><i/><span>K2 · KINSHIP</span><i/><span>K3 · KREATE</span></div>
        </div>
        <div className="hero-visual" aria-label="GAME9K learning universe illustration"><div className="halo"/><div className="planet-core">9K</div><div className="orbit orbit-a"/><div className="orbit orbit-b"/><span className="float-tag tag-one">KNOW</span><span className="float-tag tag-two">CREATE</span><span className="float-tag tag-three">LEVEL UP</span></div>
      </section>

      <section className="pillars" id="play">
        <div className="section-heading"><p className="eyebrow">ONE ECOSYSTEM · SEVEN CONNECTED EXPERIENCES</p><h2>More than a game portal.</h2><p>Curated discovery, meaningful progression and creator growth — designed as one loop.</p></div>
        <div className="pillar-grid">
          {pillars.map((pillar) => <article className="pillar-card" id={pillar.name.toLowerCase()} key={pillar.code}><span className="pillar-code">{pillar.code}</span><h3>{pillar.name}</h3><h4>{pillar.title}</h4><p>{pillar.detail}</p></article>)}
        </div>
      </section>

      <section className="culture-panel" id="join">
        <p className="eyebrow">THE GAME9K CULTURE</p><h2>KNOW. KINSHIP. KREATE.</h2>
        <div className="culture-grid"><div><b>K1 · KNOW</b><p>Knowledge · Kreativity · Kuriosity</p><small>Individual growth</small></div><div><b>K2 · KINSHIP</b><p>Kindness · Keep Promises · Kaizen</p><small>Team trust</small></div><div><b>K3 · KREATE</b><p>Kinetic · Katalyst · Kingdom</p><small>Future building</small></div></div>
      </section>
      <footer><Link className="brand" href="/"><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link><span>Learn through Play. Play to Create. Create the Future.</span></footer>
    </main>
  );
}
