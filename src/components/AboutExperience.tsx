import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { useAboutReadingBoundary } from '../hooks/useAboutReadingBoundary'
import { aboutDeckScrollState, aboutIntroLetterDelay, aboutPointerTilt } from '../garden/aboutCardMotion'
import { aboutEntryScreens } from '../garden/aboutJourney'
import { cardGlintQuery, trackCardGlint } from '../garden/cardGlint'
import { aboutCardCovers } from '../garden/aboutCardCovers'
import { observeWaterCaustics, waterCausticsWidth, waterCausticsHeight } from '../garden/waterCaustics'
import tencentLogo from '../assets/about/tencent.png'
import '../styles/contact-font.css'
import '../styles/card-glint.css'
import '../styles/about-experience.css'

const experienceProjects = [
  {
    category: '资产与制片系统',
    name: '灵机',
    contribution: '完成核心页从 0 到 1 设计，梳理 IP 资产归属关系与查找路径，并结合多 Agent 工作流及 Skills 进行需求设计提效',
  },
  {
    category: '大屏与创作体验',
    name: '腾讯视频 OTT',
    contribution: '参与剧集容器、详情页与预约功能设计，结合大屏使用习惯和数据反馈，优化内容浏览与发现体验',
  },
  {
    category: '影视制片管理系统',
    name: '如影',
    contribution: '负责短剧排播看板、品类地图等功能设计，参与剧组访谈与制片流程优化，推动线下工作流线上化',
  },
  {
    category: '内容创作平台',
    name: '创作号',
    contribution: '独立完成引导、发布等专项设计，参与创作灵感与数据中心改版，帮助创作者明确方向、改善创作体验',
  },
] as const

const capabilities = [
  {
    title: '经验覆盖 B/C 端设计场景',
    description: '积累影视行业专业用户、普通用户的使用习惯理解，负责影视制片等 B 端项目业务路径优化，并能从消费用户视角优化浏览、内容发现体验',
    tags: ['复杂系统', '内容生产与消费', '信息架构'],
  },
  {
    title: '用户研究与体验分析结合',
    description: '参与剧组访谈，结合 OTT 大屏使用习惯、竞品与数据反馈找出流程卡点，把调研结论落到具体功能和改版里',
    tags: ['用户访谈', '场景与习惯', '数据反馈'],
  },
  {
    title: 'AI 工作流与工程能力',
    description: '把多 Agent、Skills 和 Vibe Coding 用在日常设计里，打通从方案探索、初稿、写代码到走查的链路，并结合业务知识库沉淀常用步骤，加快迭代落地',
    tags: ['多 Agent 协作', 'Skills', 'Vibe Coding'],
  },
] as const

function CompanyHeader() {
  return (
    <header className="about-experience__company">
      <img className="about-experience__logo" src={tencentLogo} alt="Tencent" width="2162" height="889" loading="lazy" decoding="async" />
      <div className="about-experience__company-copy">
        <h3>腾讯科技（深圳）</h3>
        <p className="about-experience__team">
          腾讯视频 · 交互设计 · <span><time dateTime="2023-08">2023.08</time>—<time dateTime="2026-08">2026.08</time></span>
        </p>
      </div>
    </header>
  )
}

function WorkExperience() {
  return (
    <>
      <CompanyHeader />
      <ol className="about-experience__timeline" aria-label="任职期间参与的四个项目">
        {experienceProjects.map(project => (
          <li key={project.name}>
            <div className="about-experience__project-heading">
              <h4>{project.category}</h4>
              <p className="about-experience__project-name">/ {project.name}</p>
            </div>
            <p className="about-experience__contribution">{project.contribution}</p>
          </li>
        ))}
      </ol>
    </>
  )
}

function Capabilities() {
  return (
    <section className="about-experience__capabilities" aria-label="Capabilities">
      <div className="about-experience__capability-list">
        {capabilities.map(capability => (
          <article className="about-experience__capability" key={capability.title}>
            <h4>{capability.title}</h4>
            <p className="about-experience__description">{capability.description}</p>
            <ul className="about-experience__tags" aria-label="能力关键词">
              {capability.tags.map(tag => <li key={tag}>{tag}</li>)}
            </ul>
          </article>
        ))}
      </div>
    </section>
  )
}

type CardCover = typeof aboutCardCovers[number]
type CardId = CardCover['id']

function DeckCard({ cover, front, expanded, stacked, canHover, onActivate, onHover, onLeave, children }: {
  cover: CardCover
  front: boolean
  expanded: boolean
  stacked: boolean
  canHover: boolean
  onActivate: () => void
  onHover: () => void
  onLeave: () => void
  children: ReactNode
}) {
  const slotRef = useRef<HTMLDivElement>(null)
  const frontCaustics = useRef<HTMLCanvasElement>(null)
  const backCaustics = useRef<HTMLCanvasElement>(null)
  // Stacked cards each have their own visible face, with no rear card.
  const hasCaustics = front || stacked
  useLayoutEffect(() => {
    const slot = slotRef.current
    const shell = slot?.closest<HTMLElement>('.site-shell')
    if (slot && shell && frontCaustics.current && backCaustics.current) {
      return observeWaterCaustics(slot, shell, frontCaustics.current, backCaustics.current)
    }
  }, [hasCaustics])

  const pointer = useRef<{ x: number; y: number } | null>(null)
  const [stackedBack, setStackedBack] = useState(false)
  const back = stacked ? stackedBack : expanded
  const backId = `about-${cover.id}-details`
  const action = !stacked && !front ? '置于前排' : back ? '返回封面' : '查看详情'

  const paintTilt = (slot: HTMLDivElement, point: { x: number; y: number }) => {
    const tilt = aboutPointerTilt(point.x, point.y, back)
    slot.style.setProperty('--about-pointer-x', `${tilt.x}px`)
    slot.style.setProperty('--about-pointer-y', `${tilt.y}px`)
    slot.style.setProperty('--about-pointer-rx', `${tilt.rotateX}deg`)
    slot.style.setProperty('--about-pointer-ry', `${tilt.rotateY}deg`)
  }
  const resetTilt = (slot: HTMLDivElement) => {
    pointer.current = null
    for (const axis of ['x', 'y', 'rx', 'ry']) slot.style.removeProperty(`--about-pointer-${axis}`)
  }
  useLayoutEffect(() => {
    const slot = slotRef.current!
    if (!front || stacked || !canHover) resetTilt(slot)
    else if (pointer.current) paintTilt(slot, pointer.current)
  }, [front, back, stacked, canHover])

  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse' || !canHover || event.buttons) return
    if (!stacked && !front) {
      onHover()
      return
    }
    const slot = event.currentTarget
    const point = trackCardGlint(slot, event.clientX, event.clientY)
    if (!stacked && point) {
      pointer.current = point
      paintTilt(slot, point)
    }
  }
  const activate = (fromButton: boolean) => {
    if (back && !fromButton && window.getSelection()?.isCollapsed === false) return
    if (stacked) setStackedBack(!back)
    else onActivate()
  }

  return (
    <div
      ref={slotRef}
      className="about-deck-slot"
      data-about-card={cover.id}
      data-front={front}
      data-view={back ? 'back' : 'front'}
      onClick={() => activate(false)}
      onPointerMove={move}
      onPointerLeave={event => {
        resetTilt(event.currentTarget)
        onLeave()
      }}
    >
      <div className="about-deck-perspective">
        <div className="about-deck-card">
          <div className="about-deck-face about-deck-face--front card-glint-host" aria-hidden={back} inert={back}>
            {hasCaustics && <canvas ref={frontCaustics} className="about-deck-caustics" width={waterCausticsWidth} height={waterCausticsHeight} aria-hidden="true" />}
            <div className="card-glint" aria-hidden="true" />
            <div className="about-deck-chrome" aria-hidden="true" lang="en">
              <span className="about-deck-chrome__number">{cover.number}</span>
              <span className="about-deck-chrome__hint">Click to flip</span>
            </div>
            <div className="about-deck-cover" lang="en">
              <h3>{cover.title}</h3>
              <p>{cover.caption}</p>
              <span className="about-deck-cover__flower">
                <img src={cover.flower} style={cover.flowerStyle} width="76" height="76" alt="" decoding="async" />
              </span>
            </div>
          </div>
          <div id={backId} className="about-deck-face about-deck-face--back card-glint-host" aria-hidden={!back} inert={!back}>
            {hasCaustics && <canvas ref={backCaustics} className="about-deck-caustics" width={waterCausticsWidth} height={waterCausticsHeight} aria-hidden="true" />}
            <div className="card-glint" aria-hidden="true" />
            <div className="about-deck-details">{children}</div>
          </div>
        </div>
      </div>
      <button
        type="button"
        className="about-deck-flip"
        aria-controls={backId}
        aria-expanded={back}
        aria-label={`${action} · ${cover.title}`}
        onClick={event => {
          event.stopPropagation()
          activate(true)
        }}
      >
        {action}
      </button>
    </div>
  )
}

const aboutTitle = 'About Me'
const aboutIntroLines = ['Let me share a brief intro to my', 'previous work and skills']
const aboutIntroLabel = aboutIntroLines.join(' ')
const titleLetterCount = aboutTitle.replaceAll(' ', '').length
const bodyLetterCount = aboutIntroLines.join('').replaceAll(' ', '').length

function AboutIntroCopy() {
  let charIndex = 0
  const renderWords = (line: string) => line.split(' ').map((word, wordIndex) => (
    <span key={wordIndex} aria-hidden="true">
      {wordIndex > 0 && ' '}
      <span className="about-deck-intro__word">
        {[...word].map((char, index) => (
          <span
            key={index}
            className="about-deck-intro__char"
            aria-hidden="true"
            style={{ '--about-letter-delay': `${aboutIntroLetterDelay(charIndex++, titleLetterCount, bodyLetterCount)}ms` } as CSSProperties}
          >
            {char}
          </span>
        ))}
      </span>
    </span>
  ))

  return (
    <>
      <h2 id="about-title" className="about-deck-intro__line" aria-label={aboutTitle}>{renderWords(aboutTitle)}</h2>
      <p aria-label={aboutIntroLabel}>
        <span className="about-deck-intro__accessible">{aboutIntroLabel}</span>
        {aboutIntroLines.map(line => (
          <span key={line} className="about-deck-intro__line" aria-hidden="true">{renderWords(line)}</span>
        ))}
      </p>
    </>
  )
}

export function AboutExperience() {
  const ref = useRef<HTMLElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const introRef = useRef<HTMLDivElement>(null)
  const hover = useRef<{ card: CardId; timer: number } | null>(null)
  const [stacked, setStacked] = useState(true)
  const [canHover, setCanHover] = useState(false)
  const [front, setFront] = useState<CardId>('work')
  const [expanded, setExpanded] = useState(false)
  useAboutReadingBoundary(ref)

  const cancelHover = () => {
    if (!hover.current) return
    window.clearTimeout(hover.current.timer)
    hover.current = null
  }
  const queueHover = (card: CardId) => {
    if (expanded || hover.current?.card === card) return
    cancelHover()
    hover.current = {
      card,
      timer: window.setTimeout(() => {
        hover.current = null
        setFront(card)
      }, 80),
    }
  }
  const activate = (card: CardId) => {
    cancelHover()
    if (card === front) setExpanded(!expanded)
    else {
      setFront(card)
      setExpanded(false)
    }
  }

  useLayoutEffect(() => {
    const shell = ref.current?.closest<HTMLElement>('.site-shell')
    const stage = stageRef.current
    const intro = introRef.current
    if (!shell || !stage || !intro) return

    const slots = Array.from(stage.querySelectorAll<HTMLElement>('[data-about-card]'))
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const compact = window.matchMedia?.('(max-width: 800px)')
    const hoverMedia = window.matchMedia?.(cardGlintQuery)
    let staticMode = false
    let frame = 0
    let top = 0, height = 1, viewport = 1
    let lastOffset: number | undefined
    let lastBeforeEntry: boolean | undefined
    let introWriting = false
    let lastIntroExit: number | undefined

    const paint = () => {
      frame = 0
      const offset = shell.scrollTop - top
      if (offset === lastOffset) return
      lastOffset = offset
      const beforeEntry = offset <= -aboutEntryScreens * viewport
      if (staticMode && beforeEntry === lastBeforeEntry) return
      lastBeforeEntry = beforeEntry
      stage.toggleAttribute('data-scroll-hidden', beforeEntry)
      stage.toggleAttribute('inert', beforeEntry)
      const poses = staticMode ? null : aboutDeckScrollState(offset, viewport, height)
      const introExit = poses?.introExit ?? 0
      intro.toggleAttribute('data-scroll-hidden', beforeEntry || introExit === 1)
      if (!poses) {
        introWriting = false
        intro.removeAttribute('data-intro-reveal')
      } else {
        if (poses.introEntry === 'trigger') introWriting = true
        if (poses.introEntry === 'reset') introWriting = false
        const reveal = introWriting ? 'writing' : 'waiting'
        if (intro.dataset.introReveal !== reveal) intro.dataset.introReveal = reveal
      }
      if (introExit !== lastIntroExit) {
        intro.style.setProperty('--about-text-exit', String(introExit))
        lastIntroExit = introExit
      }
      slots.forEach((slot, index) => {
        const { y, opacity } = poses?.cards[index] ?? { y: 0, opacity: beforeEntry ? 0 : 1 }
        const hidden = beforeEntry || opacity === 0
        slot.style.setProperty('--about-scroll-y', `${y}px`)
        slot.style.setProperty('--about-scroll-opacity', String(opacity))
        slot.toggleAttribute('data-scroll-hidden', hidden)
        slot.toggleAttribute('inert', hidden)
        if (hidden && hover.current?.card === slot.dataset.aboutCard) cancelHover()
      })
    }
    const cancelFrame = () => {
      if (frame) cancelAnimationFrame(frame)
      frame = 0
    }
    const schedule = () => {
      if (!frame && !document.hidden) frame = requestAnimationFrame(paint)
    }
    const measure = () => {
      cancelFrame()
      if (document.hidden) return
      const rect = stage.getBoundingClientRect()
      top = rect.top - shell.getBoundingClientRect().top + shell.scrollTop
      height = rect.height
      viewport = shell.clientHeight || window.innerHeight
      lastOffset = undefined
      lastBeforeEntry = undefined
      paint()
    }
    const syncSettings = () => {
      cancelHover()
      staticMode = Boolean(reduced?.matches || compact?.matches)
      setStacked(staticMode)
      setCanHover(Boolean(hoverMedia?.matches))
      measure()
    }
    const handleVisibility = () => {
      if (document.hidden) cancelHover()
      measure()
    }

    syncSettings()
    shell.addEventListener('scroll', schedule, { passive: true })
    shell.addEventListener('readinggeometrychange', measure)
    window.addEventListener('resize', measure)
    document.addEventListener('visibilitychange', handleVisibility)
    const queries = [reduced, compact, hoverMedia]
    queries.forEach(query => query?.addEventListener('change', syncSettings))
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(shell)
    observer?.observe(stage)

    return () => {
      cancelHover()
      cancelFrame()
      observer?.disconnect()
      shell.removeEventListener('scroll', schedule)
      shell.removeEventListener('readinggeometrychange', measure)
      window.removeEventListener('resize', measure)
      document.removeEventListener('visibilitychange', handleVisibility)
      queries.forEach(query => query?.removeEventListener('change', syncSettings))
    }
  }, [])

  return (
    <section ref={ref} id="about" className="about-experience" data-about-chapter aria-labelledby="about-title" lang="zh-CN">
      <div className="about-experience__content" data-about-content>
        <div ref={stageRef} className="about-deck-stage" data-static={stacked}>
          <div ref={introRef} className="about-deck-intro" lang="en">
            <AboutIntroCopy />
          </div>
          <div className="about-deck">
            {aboutCardCovers.map(cover => (
              <DeckCard
                key={cover.id}
                cover={cover}
                front={front === cover.id}
                expanded={front === cover.id && expanded}
                stacked={stacked}
                canHover={canHover}
                onActivate={() => activate(cover.id)}
                onHover={() => queueHover(cover.id)}
                onLeave={() => { if (hover.current?.card === cover.id) cancelHover() }}
              >
                {cover.id === 'work' ? <WorkExperience /> : <Capabilities />}
              </DeckCard>
            ))}
          </div>
          <span className="about-deck-reading-end" data-about-reading-end aria-hidden="true" />
        </div>
      </div>
    </section>
  )
}
