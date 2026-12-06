import { useRef } from 'react'
import { heroContent, heroContinuation } from '../garden/content'
import { useHeroReading } from '../hooks/useHeroReading'
import { ProfileCard } from './ProfileCard'
import '../styles/hero-reading.css'

export function DigitalGardenHero({ language = 'en' }: { language?: 'en' | 'zh' }) {
  const content = heroContent[language]
  const heroRef = useRef<HTMLElement>(null)
  useHeroReading(heroRef, language)
  return (
    <section ref={heroRef} id="top" className="hero snap-section is-ready garden-intro" aria-label="Yulia portfolio introduction" lang={language}>
      <div className="hero__quiet-zone" aria-hidden="true" />
      <div className="hero__grain" aria-hidden="true" />
      <div className="garden-intro__stage">
        {language === 'en' && <button type="button" className="profile-entry" aria-controls="reading-profile">
          Go to contact details
        </button>}
        <div className="garden-intro__window" data-reading-window>
          <div className="garden-intro__track" data-reading-track>
            <h1 id="intro-title" className="garden-intro__paragraph">
              {content.intro.map((line) => (
                <span className="garden-intro__line" data-reading-line key={line}>
                  <span className="garden-intro__reveal">{line}{' '}</span>
                </span>
              ))}
            </h1>
            {content.practice.length > 0 && <p className="garden-intro__paragraph">
              {content.practice.map((line) => (
                <span className="garden-intro__line" data-reading-line key={line}>
                  <span className="garden-intro__reveal">{line}{' '}</span>
                </span>
              ))}
            </p>}
            {language === 'en' && heroContinuation.map((paragraph, index) => (
              <p key={paragraph[0]} className="garden-intro__paragraph" data-reading-continuation={index === 0 ? '' : undefined}>
                {paragraph.map(line => (
                  <span className="garden-intro__line" data-reading-line key={line}>
                    <span className="garden-intro__reveal">{line}{' '}</span>
                  </span>
                ))}
              </p>
            ))}
            {language === 'en' && <div id="reading-profile" data-reading-card inert><ProfileCard /></div>}
          </div>
        </div>
      </div>
    </section>
  )
}
