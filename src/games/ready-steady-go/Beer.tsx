/** Bubbles on their way up: where (% from the left), how big (px), how long they take and when (s). */
const BUBBLES = [
  [8, 7, 4.2, 0],
  [19, 4, 5.4, 2.1],
  [31, 6, 4.8, 3.4],
  [44, 4, 5.9, 0.9],
  [57, 8, 4.4, 2.7],
  [68, 5, 5.2, 1.4],
  [80, 6, 4.6, 3.9],
  [92, 4, 5.6, 0.4],
];

/** The end screen's background: a full beer that somebody drinks, gulp by gulp, until it is empty. */
export default function Beer() {
  return (
    <div className="rsg-beer" aria-hidden="true">
      <div className="rsg-beer-level">
        <div className="rsg-beer-slosh">
          <span className="rsg-beer-foam" />
          {BUBBLES.map(([left, size, time, wait]) => (
            <i key={left} style={{ left: `${left}%`, width: size, height: size, animationDuration: `${time}s`, animationDelay: `-${wait}s` }} />
          ))}
        </div>
      </div>
    </div>
  );
}
