import {
  CATEGORY_LABELS,
  CONVERSION_FORMATS,
  MEDIA_CATEGORIES,
  RECOGNISED_ONLY,
  RAW_INPUT_FORMATS,
  formatLabel,
} from '../lib/formats'
import { CategoryIcon } from './Icons'

export function FormatsSection() {
  return (
    <section id="formats" className="section" aria-labelledby="formats-heading">
      <div className="container">
        <div className="formats-heading">
          <div>
            <h2 id="formats-heading" className="section-title">Supported formats</h2>
          </div>
          <p className="section-lead">Choose from the formats available for each media type.</p>
        </div>

        <div className="format-list">
          {MEDIA_CATEGORIES.map((category) => (
            <article key={category} className="format-row">
              <div className="format-category">
                <CategoryIcon category={category} aria-hidden="true" />
                <h3>{CATEGORY_LABELS[category].singular}</h3>
              </div>
              <ul className="format-options">
                {CONVERSION_FORMATS[category].map((format) => (
                  <li key={format}>
                    <span>{formatLabel(format)}</span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>

        <div className="raw-format-section" aria-labelledby="raw-formats-heading">
          <div className="raw-format-heading">
            <h3 id="raw-formats-heading">RAW camera inputs</h3>
            <span>Input formats</span>
          </div>
          <p className="raw-format-description">
            Convert supported camera RAW files into JPEG and PNG. Camera compatibility varies.
          </p>
          <ul className="format-options raw-format-options">
            {RAW_INPUT_FORMATS.map((format) => (
              <li key={format}>{formatLabel(format)}</li>
            ))}
          </ul>
        </div>

        <p className="footnote">
          {RECOGNISED_ONLY.image.map(formatLabel).join(' and ')} and {RECOGNISED_ONLY.raw
            .filter((format) => !RAW_INPUT_FORMATS.some((supported) => supported === format))
            .map(formatLabel).join(', ')} are recognized for identification only. RAW decoding depends on camera-model support in LibRaw.
        </p>
      </div>
    </section>
  )
}
