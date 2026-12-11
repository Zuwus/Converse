import { LogoMark } from './Icons'

export function Brand() {
  return (
    <a className="brand" href="#top" aria-label="CONVERSE home">
      <LogoMark />
      <span className="brand-copy">
        <span className="brand-name">CONVERSE</span>
        <span className="brand-tagline">Every format. One destination.</span>
      </span>
    </a>
  )
}
