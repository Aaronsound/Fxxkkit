import { useId } from 'react'

const brim = 'M1 7Q1-1 8 0C34 1 73-2 98 0Q105 0 105 7L105 24Q105 31 98 31C72 30 36 33 8 32Q1 33 1 26Z'

export default function ChristmasHat() {
  const id = useId()
  const paint = (name: string) => `url(#${id}-${name})`

  return (
    <svg
      className="christmas-hat"
      viewBox="0 0 148 114"
      overflow="visible"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={id + '-velvet'} x1="12%" y1="65%" x2="87%" y2="21%">
          <stop stopColor="#470311" />
          <stop offset=".23" stopColor="#8f0a18" />
          <stop offset=".46" stopColor="#700616" />
          <stop offset=".73" stopColor="#a30e1b" />
          <stop offset=".9" stopColor="#bb1e28" />
          <stop offset="1" stopColor="#751321" />
        </linearGradient>
        <linearGradient id={id + '-tail'} x1="10%" y1="35%" x2="66%" y2="52%">
          <stop stopColor="#5e0912" />
          <stop offset=".22" stopColor="#cc3133" />
          <stop offset=".47" stopColor="#a6111e" />
          <stop offset=".74" stopColor="#660713" />
          <stop offset="1" stopColor="#2a0309" />
        </linearGradient>
        <radialGradient id={id + '-wool'} cx="18%" cy="35%" r="84%">
          <stop stopColor="#fffbed" />
          <stop offset=".5" stopColor="#f5ead6" />
          <stop offset=".87" stopColor="#e3d6bc" />
          <stop offset="1" stopColor="#c1af96" />
        </radialGradient>
        <linearGradient id={id + '-edge'} x2="0" y2="1">
          <stop stopColor="#80604b" stopOpacity=".38" />
          <stop offset=".16" stopColor="#fff9ef" stopOpacity=".32" />
          <stop offset=".55" stopColor="#fff" stopOpacity="0" />
          <stop offset=".88" stopColor="#927355" stopOpacity=".13" />
          <stop offset="1" stopColor="#463022" stopOpacity=".46" />
        </linearGradient>
        <radialGradient id={id + '-bobble'} cx="28%" cy="30%" r="74%">
          <stop stopColor="#fffef4" />
          <stop offset=".48" stopColor="#fbf1db" />
          <stop offset=".81" stopColor="#e1d1b8" />
          <stop offset="1" stopColor="#ad957d" />
        </radialGradient>
        <filter id={id + '-soft'} x="-25%" y="-25%" width="150%" height="150%">
          <feGaussianBlur stdDeviation="2" />
        </filter>
        <filter
          id={id + '-fabric'}
          x="-40%"
          y="-45%"
          width="180%"
          height="200%"
          colorInterpolationFilters="sRGB"
        >
          <feTurbulence
            type="fractalNoise"
            baseFrequency=".38 .52"
            numOctaves="3"
            seed="23"
            result="grain"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="grain"
            scale="3"
            xChannelSelector="R"
            yChannelSelector="B"
            result="cloth"
          />
          <feColorMatrix
            in="grain"
            values="1 1 1 0 -1  1 1 1 0 -1  1 1 1 0 -1  0 0 0 0 1"
            result="fibres"
          />
          <feComposite in="cloth" in2="fibres" operator="arithmetic" k2="1" k3=".15" k4="-.075" />
          <feComposite in2="cloth" operator="in" />
          <feDropShadow dx="0" dy="2" stdDeviation="2" floodColor="#311b11" floodOpacity=".25" />
          <feDropShadow dx="1" dy="8" stdDeviation="9" floodColor="#251810" floodOpacity=".34" />
        </filter>
      </defs>
      <g filter={paint('fabric')}>
        <path
          fill={paint('velvet')}
          d="M44 86C41 69 34 59 39 43L47 9C54-1 65 0 80 8 101 18 121 32 134 56Z"
        />
        <g filter={paint('soft')}>
          <path fill="#26010c" d="M38 54Q59 32 62 16Q65 7 56 5C49 3 42 33 38 54" />
          <path fill="#e8413d" opacity=".52" d="M58 4Q74 9 60 35Q85 12 58 4" />
          <path fill="#40030d" opacity=".6" d="M96 66Q109 51 95 29Q117 50 112 60Z" />
          <path fill="#51000d" opacity=".62" d="M58 76Q64 64 89 44Q70 65 70 73Z" />
          <path fill="#370309" d="M41 73Q98 59 130 46L135 55 44 83Z" />
        </g>
        <path
          fill={paint('tail')}
          d="M15 72C20 58 21 28 31 14 39 3 48 6 56 4 47 16 52 31 37 54Q30 63 26 76Z"
        />
        <path fill="#34040f" opacity=".72" d="M25 68C34 52 34 44 47 27Q42 45 25 68" />
        <circle cx="14" cy="78" r="11.6" fill={paint('bobble')} />
        <g transform="translate(34 79) rotate(-17)">
          <path d={brim} fill={paint('wool')} />
          <path d={brim} fill={paint('edge')} />
        </g>
      </g>
    </svg>
  )
}
