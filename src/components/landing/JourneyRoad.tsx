import { Reveal } from "./Reveal";

type Step = { n: string; title: string; body: string; tag: string };

/** Four steps along a winding road. The road draws itself and the pins pop in as it scrolls into view. */
export function JourneyRoad({ steps }: { steps: Step[] }) {
  return (
    <div className="jr">
      <svg className="jr-road" viewBox="0 0 1200 190" preserveAspectRatio="none" aria-hidden>
        <defs>
          <linearGradient id="jrg" x1="0" x2="1"><stop offset="0" stopColor="#e6128a" /><stop offset=".5" stopColor="#ffd35c" /><stop offset="1" stopColor="#7ac943" /></linearGradient>
        </defs>
        <path d="M20 120 C 180 20, 320 20, 400 100 S 620 190, 800 90 S 1050 10, 1180 90" fill="none" stroke="rgba(255,255,255,.08)" strokeWidth="34" strokeLinecap="round" />
        <path className="jr-dash" d="M20 120 C 180 20, 320 20, 400 100 S 620 190, 800 90 S 1050 10, 1180 90" fill="none" stroke="url(#jrg)" strokeWidth="5" strokeLinecap="round" strokeDasharray="2 16" />
      </svg>
      <div className="jr-steps">
        {steps.map((s, i) => (
          <Reveal key={s.n} delay={i * 160} className="jr-step">
            <div className="jr-pin"><span>{s.n}</span></div>
            <h3>{s.title}</h3>
            <p>{s.body}</p>
            <div className="jr-tag">{s.tag}</div>
          </Reveal>
        ))}
      </div>
    </div>
  );
}
