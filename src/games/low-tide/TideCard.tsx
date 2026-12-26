/**
 * The front of a card: a strip of beach with as much water on it as the card counts, so the level
 * says the same as the number; 0 and below are dry sand. 50 x 70, drawn as one picture, so it stays sharp at any size.
 */
export default function TideCard({ n }: { n: number }) {
  const deep = n >= 9;
  const top = 66 - n * 4.7;
  return (
    <svg className="lt-face" viewBox="0 0 50 70" aria-hidden="true">
      <rect width="50" height="70" fill="#f6e3b4" />
      {n > 0 && (
        <>
          <path d={wave(top - 3)} fill="#fff" />
          <path d={wave(top)} fill={deep ? '#0f5f7d' : n >= 5 ? '#4fb3c8' : '#93dbe0'} />
        </>
      )}
      {/* A minus sign has blank room on its left: a little to the left puts the drawn number in the middle. */}
      <text x={n < 0 ? 24.4 : 25} y={n < 0 ? 46 : 47} textAnchor="middle" className="lt-num" fill={deep ? '#fff' : '#0d2c3a'} fontSize={n < 0 ? 30 : 34}>
        {num(n)}
      </text>
    </svg>
  );
}

/** A number as it is printed: with a real minus sign. */
export const num = (n: number) => String(n).replace('-', '−');

/** The water from `y` down to `floor`, 50 wide, its edge in small waves. */
export const wave = (y: number, floor = 70) => `M0 ${y}q6.25-5 12.5 0t12.5 0 12.5 0 12.5 0V${floor}H0z`;
