import { useId } from 'react'

function Metal({ id }: { id: string }) {
  return (
    <>
      <linearGradient id={id + '-gold'}>
        <stop stopColor="#974409" />
        <stop offset=".11" stopColor="#f8ab32" />
        <stop offset=".28" stopColor="#fff4ae" />
        <stop offset=".44" stopColor="#ffd05b" />
        <stop offset=".73" stopColor="#bb5d0d" />
        <stop offset=".91" stopColor="#f7aa30" />
        <stop offset="1" stopColor="#9c4609" />
      </linearGradient>
      <radialGradient id={id + '-bead'} cx=".32" cy=".24" r=".73">
        <stop stopColor="#fffce4" />
        <stop offset=".28" stopColor="#ffe178" />
        <stop offset=".66" stopColor="#ed8e16" />
        <stop offset="1" stopColor="#8b3808" />
      </radialGradient>
      <filter id={id + '-shadow'} x="-45%" y="-40%" width="190%" height="195%">
        <feDropShadow dx="0" dy="1" stdDeviation=".8" floodColor="#4b2108" floodOpacity=".32" />
        <feDropShadow dx="1" dy="4" stdDeviation="4" floodColor="#311706" floodOpacity=".26" />
      </filter>
    </>
  )
}

export function Lantern() {
  const id = useId()
  const paint = (name: string) => `url(#${id}-${name})`
  return (
    <svg viewBox="0 0 80 80" overflow="visible" aria-hidden="true" focusable="false">
      <defs>
        <Metal id={id} />
        <radialGradient id={id + '-silk'} cx=".40" cy=".44" r=".59">
          <stop stopColor="#ff8933" />
          <stop offset=".41" stopColor="#ff4316" />
          <stop offset=".68" stopColor="#e41414" />
          <stop offset=".9" stopColor="#a10416" />
          <stop offset="1" stopColor="#6e0312" />
        </radialGradient>
        <linearGradient id={id + '-thread'}>
          <stop stopColor="#7d0410" />
          <stop offset=".28" stopColor="#f9291b" />
          <stop offset=".45" stopColor="#ff6734" />
          <stop offset=".61" stopColor="#c0100c" />
          <stop offset=".83" stopColor="#eb2413" />
          <stop offset="1" stopColor="#8b0314" />
        </linearGradient>
      </defs>
      <g filter={paint('shadow')}>
        <g transform="rotate(10 40 36)">
          <path d="M36 10C31-2 49-2 44 10" stroke="#a10b17" strokeWidth="2.8" fill="none" />
          <path d="M37 7Q36 1 41 2" fill="none" stroke="#fa6331" />
          <path
            d="M36 65Q34 72 34 78L36 77L37 79L39 78L40 80L42 78L44 79L45 77L47 78L44 65Z"
            fill={paint('thread')}
          />
          <circle cx="40" cy="62" r="3.8" fill={paint('bead')} />
          <rect x="35" y="65" width="10" height="3" rx="1.5" fill={paint('gold')} />
          <rect x="27" y="7" width="26" height="53" rx="3" fill={paint('gold')} />
          <path d="M30 10H50M30 57H50" stroke="#a95214" strokeWidth="1.2" strokeOpacity=".65" />
          <ellipse cx="40" cy="33.5" rx="32" ry="22.5" fill={paint('silk')} />
          <g strokeLinecap="round" fill="none">
            {[1, -1].map((sign) => (
              <g key={sign} transform={`translate(40 33.5) scale(${sign} 1)`}>
                {['M3-21C11-15 11 15 3 21', 'M8-21C25-13 25 13 8 21', 'M12-20C32-12 32 12 12 20'].map(
                  (rib) => (
                    <g key={rib}>
                      <path d={rib} stroke="#680301" strokeWidth="2.4" opacity=".35" />
                      <path
                        d={rib}
                        transform="translate(-.9 0)"
                        stroke="#ffb03d"
                        strokeWidth="1.2"
                        opacity=".87"
                      />
                    </g>
                  ),
                )}
              </g>
            ))}
            <path d="M25 13Q40 10 55 13M25 54Q40 57 55 54" stroke={paint('gold')} strokeWidth="3" />
            <path d="M17 24Q20 18 27 16" stroke="#ffc37e" opacity=".72" strokeWidth="1.8" />
          </g>
        </g>
      </g>
    </svg>
  )
}

export function Bell() {
  const id = useId()
  const paint = (name: string) => `url(#${id}-${name})`
  const body =
    'M40 18C27 18 23 28 22 39C21 52 17 54 13 58Q9 64 17 66Q40 71 63 66Q71 64 67 58C63 54 59 52 58 39C57 28 53 18 40 18Z'
  return (
    <svg viewBox="0 0 80 80" overflow="visible" aria-hidden="true" focusable="false">
      <defs>
        <Metal id={id} />
        <linearGradient id={id + '-shine'} x2="0" y2="1">
          <stop stopColor="#732602" stopOpacity=".83" />
          <stop offset=".32" stopColor="#ff9d08" stopOpacity=".1" />
          <stop offset=".45" stopColor="#ffffce" stopOpacity=".34" />
          <stop offset=".77" stopColor="#8c3602" stopOpacity=".48" />
          <stop offset=".87" stopColor="#fff27f" stopOpacity=".75" />
          <stop offset="1" stopColor="#843000" stopOpacity=".38" />
        </linearGradient>
        <linearGradient id={id + '-satin'} x2=".32" y2="1">
          <stop stopColor="#014b33" />
          <stop offset=".22" stopColor="#2abb83" />
          <stop offset=".34" stopColor="#56d995" />
          <stop offset=".53" stopColor="#009060" />
          <stop offset="1" stopColor="#013723" />
        </linearGradient>
        <radialGradient id={id + '-ruby'} cx=".31" cy=".2" r=".76">
          <stop stopColor="#ffdbb1" />
          <stop offset=".29" stopColor="#ff4c36" />
          <stop offset="1" stopColor="#9a0416" />
        </radialGradient>
      </defs>
      <g filter={paint('shadow')}>
        <g transform="rotate(15 40 40)">
          <path d={body} fill={paint('gold')} />
          <path d={body} fill={paint('shine')} />
          <path d="M32 28Q26 34 25 47Q29 45 32 28" fill="#fffddb" opacity=".8" />
          <path d="M20 52Q40 48 60 52" fill="none" stroke="#a0530d" strokeWidth="2" />
          <path d="M19 53Q40 49 61 53" fill="none" stroke="#ffda61" strokeWidth="1.5" />
          <ellipse cx="40" cy="63" rx="28" ry="6.5" fill={paint('gold')} />
          <ellipse cx="40" cy="63.6" rx="25" ry="4.2" fill="#6a2509" />
          <path d="M17 64Q40 68 63 64Q42 71 17 64" fill="#e4831c" />
          <circle cx="40" cy="68" r="6.8" fill={paint('bead')} />
          <path d="M36 15C32 1 48 1 44 15" stroke={paint('gold')} strokeWidth="3" fill="none" />
          {[1, -1].map((sign) => (
            <g key={sign} transform={`translate(40 18) scale(${sign} 1)`}>
              <path d="M0-2C13 0 13 14 24 13L19 19L19 24C7 21 10 5 0 5Z" fill={paint('satin')} />
              <path d="M0 0Q19-24 22-6C24 6 19 10 0 4Z" fill={paint('satin')} />
              <path d="M2 3Q23-6 19 2Q17 7 2 3" fill="#003e28" />
              <path d="M2 3Q10 3 17 0Q10 6 2 3" fill="#02925c" />
            </g>
          ))}
          <circle cx="40" cy="20" r="6.5" fill={paint('ruby')} />
        </g>
      </g>
    </svg>
  )
}
