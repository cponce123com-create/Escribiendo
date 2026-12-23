import styles from "./guide.module.css";

// La luz, las aves y el libro se mueven a distintas velocidades sin animar el texto.
export function BookLandscape() {
  return (
    <svg className={styles.landscape} viewBox="0 0 600 300" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="guide-sun" x2="0" y2="1">
          <stop stopColor="#ffedaa" />
          <stop offset="1" stopColor="#ec9752" />
        </linearGradient>
        <linearGradient id="guide-paper">
          <stop stopColor="#f5d59f" />
          <stop offset=".32" stopColor="#fff8db" />
          <stop offset=".78" stopColor="#ffedc3" />
          <stop offset="1" stopColor="#c9915c" />
        </linearGradient>
        <linearGradient id="guide-edge">
          <stop stopColor="#b27247" />
          <stop offset=".36" stopColor="#fadba3" />
          <stop offset=".85" stopColor="#dfa363" />
          <stop offset="1" stopColor="#995731" />
        </linearGradient>
        <linearGradient id="guide-hills" x2="0" y2="1">
          <stop stopColor="#8fc9aa" />
          <stop offset="1" stopColor="#2b8177" />
        </linearGradient>
        <radialGradient id="guide-shadow">
          <stop stopColor="#001e25" stopOpacity=".8" />
          <stop offset="1" stopColor="#001e25" stopOpacity="0" />
        </radialGradient>
        <path id="guide-spark" d="M0-10Q1-1 8 0 1 1 0 10-1 1-8 0-1-1 0-10" fill="#ffdf96" />
        <path id="guide-pine" d="M0 0v-8l-9 2 6-10-4 1 5-9-3 1 5-16 5 16-3-1 5 9-4-1 6 10-8-2v8Z" />
        <g id="guide-pages">
          <path
            d="M300 260Q289 264 280 254C217 222 145 248 75 222L137 150 300 188Z"
            fill="#082f35"
            stroke="#ddb271"
            strokeWidth="2"
          />
          <path d="M300 251C239 203 165 244 87 218L143 149 300 184Z" fill="url(#guide-edge)" />
          <path
            d="M88 218C166 241 244 201 300 250M93 214C163 233 240 196 300 247M100 209C172 226 238 189 300 245"
            stroke="#99572f"
            strokeOpacity=".68"
            fill="none"
          />
          <path d="M300 246C241 188 171 231 100 208L153 142 300 182" fill="#ffe3a9" />
          <path d="M300 245C249 189 176 224 105 206L154 142 300 184" fill="#b97d48" />
          <path
            d="M300 245C245 183 178 222 112 201L157 141Q243 130 300 186Z"
            fill="url(#guide-paper)"
          />
          <path d="M300 244Q277 193 156 143C228 140 266 158 300 181Z" fill="#fff7d9" />
          <path
            d="M300 242C273 202 217 202 141 194M292 226Q261 195 150 188M286 215Q251 186 160 183"
            fill="none"
            stroke="#b28151"
            strokeWidth="1.3"
            strokeOpacity=".44"
          />
        </g>
      </defs>
      <ellipse cx="300" cy="252" rx="256" ry="30" fill="url(#guide-shadow)" />
      <g fill="none" stroke="#ffdc94" strokeOpacity=".42">
        <path d="M142 155A172 172 0 0 1 458 155" strokeDasharray="1 6" strokeWidth="1.6" />
        <path d="M57 191C-16 110 553 26 543 118Q541 133 498 157" />
        <path d="M494 82q78 6 74 30t-79 55" strokeDasharray="4 5" />
      </g>
      <g className={styles.light}>
        <circle cx="316" cy="110" r="63" fill="none" stroke="#ffda8f" strokeOpacity=".55" />
        <circle cx="316" cy="110" r="56" fill="url(#guide-sun)" />
        <path
          d="M250 101h60m-74 6h54m34-28h78m-41-6h27"
          stroke="#fff5c2"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </g>
      <g className={styles.stars}>
        <use href="#guide-spark" transform="translate(110 101) scale(1.3)" />
        <use href="#guide-spark" transform="translate(201 52) scale(.65)" />
        <use href="#guide-spark" transform="translate(420 48)" />
        <use href="#guide-spark" transform="translate(510 134) scale(1.3)" />
        <use href="#guide-spark" transform="translate(69 166) scale(.55)" />
        <use href="#guide-spark" transform="translate(554 199) scale(.65)" />
        <g fill="#ffe1a2">
          <circle cx="451" cy="82" r="3" />
          <circle cx="57" cy="147" r="3" />
          <circle cx="174" cy="72" r="2" />
          <circle cx="523" cy="57" r="1.7" />
          <circle cx="28" cy="118" r="1.4" />
          <circle cx="266" cy="30" r="1.4" />
          <circle cx="127" cy="71" r="1.4" />
          <circle cx="481" cy="162" r="1.7" />
        </g>
      </g>
      <g className={styles.birds} fill="#082f34">
        <path d="M290 83q12-3 16 5 3-12 19-13-13 5-18 20-5-9-17-12M330 64q8-2 12 3 2-7 12-8-8 4-11 13-6-7-13-8M324 96q8-3 13 1 1-6 11-9-8 5-10 14-5-6-14-6" />
      </g>
      <g className={styles.book}>
        <use href="#guide-pages" />
        <use href="#guide-pages" transform="translate(600) scale(-1 1)" />
        <path
          d="M366 217q12-3 24-4c28 11 6 41 39 53l-20 1-11 10c-26-22-3-46-32-60"
          fill="#bd5138"
        />
        <path d="M368 217q7-2 15-2c27 12 3 40 31 52l-14 8c-22-20-4-47-32-58" fill="#e98159" />
        <path
          d="M154 146 202 121 221 124 258 91 276 108 288 105 319 126 358 98 388 119 403 113 447 145 300 184Z"
          fill="url(#guide-hills)"
        />
        <path
          d="M229 119 258 91 276 108 288 105 304 116 280 112 269 119 257 104 248 115 244 111ZM340 112 358 98 380 114 357 107 350 113 351 108Z"
          fill="#ffefc7"
        />
        <path
          d="M154 146Q209 111 260 126L289 135Q337 150 371 127L402 112 447 145 300 192Z"
          fill="#338d7c"
        />
        <path
          d="M149 148 184 128Q223 129 275 153L316 163Q352 139 386 137L445 133 455 151 300 199Z"
          fill="#12645f"
        />
        <path
          d="M314 133c-57 10 47 13 14 24-9 3-31 6-22 13l22 13-28 22-16-20c-29-34 65-29 36-37-24-7-44-11-6-15"
          fill="#f9d890"
        />
        <path
          d="M149 144Q228 139 300 205Q358 150 448 143L465 164C390 163 334 188 300 218Q251 169 134 164Z"
          fill="#093e42"
        />
        <g fill="#093e42">
          <use href="#guide-pine" transform="translate(158 151) scale(1.1)" />
          <use href="#guide-pine" transform="translate(177 154) scale(1.7)" />
          <use href="#guide-pine" transform="translate(194 156) scale(.95)" />
          <use href="#guide-pine" transform="translate(210 163) scale(1.35)" />
          <use href="#guide-pine" transform="translate(226 170) scale(.72)" />
          <use href="#guide-pine" transform="translate(239 176) scale(1)" />
          <use href="#guide-pine" transform="translate(359 177) scale(.7)" />
          <use href="#guide-pine" transform="translate(372 168) scale(1)" />
          <use href="#guide-pine" transform="translate(389 168) scale(1.6)" />
          <use href="#guide-pine" transform="translate(409 153) scale(1.08)" />
          <use href="#guide-pine" transform="translate(428 157) scale(1.95)" />
          <use href="#guide-pine" transform="translate(449 155) scale(1.2)" />
        </g>
        <path
          d="M134 164Q243 164 300 218Q357 164 465 164C402 185 361 171 300 236 239 171 198 185 134 164"
          fill="#ffefc6"
        />
        <path d="M151 170Q255 177 300 232Q345 177 449 170" stroke="#cb985e" fill="none" />
      </g>
    </svg>
  );
}
