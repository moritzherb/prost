/**
 * The front of a card: a strip of beach with as much water on it as the card counts, so the level
 * says the same as the number. 50 x 70, drawn as one picture, so it stays sharp at any size.
 */
export default function TideCard({ n }: { n: number }) {
  const deep = n >= 9;
  const top = 66 - n * 4.7;
  return (
    <svg className="lt-face" viewBox="0 0 50 70" aria-hidden="true">
      <rect width="50" height="70" fill="#f6e3b4" />
      {n > 0 ? (
        <>
          <path d={wave(top - 3)} fill="#fff" />
          <path d={wave(top)} fill={deep ? '#0f5f7d' : n >= 5 ? '#4fb3c8' : '#93dbe0'} />
        </>
      ) : (
        <g fill="none" stroke="#dcbf83" strokeWidth="2" strokeLinecap="round">
          <path d="M6 60q5-3 10 0t10 0" />
          <path d="M28 65q4-2 8 0t8 0" />
        </g>
      )}
      {n < 0 && (
        <g>
          <path d="M25 65 8 50a17 13.5 0 0 1 34 0z" fill={n === -2 ? '#f2a7a0' : '#fff'} stroke="#0d2c3a" strokeWidth="1.6" strokeLinejoin="round" />
          {n === -2 ? <circle cx="25" cy="52" r="6.5" fill="#fff" stroke="#0d2c3a" strokeWidth="1.6" /> : <path d="M25 64V38M25 64 15 41M25 64 35 41" stroke="#0d2c3a" strokeWidth="1.6" strokeLinecap="round" />}
        </g>
      )}
      <text x="25" y={n < 0 ? 29 : 47} textAnchor="middle" className="lt-num" fill={deep ? '#fff' : '#0d2c3a'} fontSize={n < 0 ? 28 : 34}>
        {num(n)}
      </text>
    </svg>
  );
}

/** A number as it is printed: with a real minus sign. */
export const num = (n: number) => String(n).replace('-', '−');

/** The water from `y` down to `floor`, 50 wide, its edge in small waves. */
export const wave = (y: number, floor = 70) => `M0 ${y}q6.25-5 12.5 0t12.5 0 12.5 0 12.5 0V${floor}H0z`;
