import "./sleeper.css";

/**
 * Someone asleep in a moonlit room while their phone lights up: a customer asks, the bot answers, nobody
 * wakes. At the end of the homepage, with slow rings breathing out behind it. CSS only, no script; the
 * drawing and its credits live in sleeper.css.
 */
/** The rings, innermost first: ring n sits n steps out from the middle of the scene. */
const RINGS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

export function Sleeper() {
  const light = <span className="sl-light" />;
  return (
    <div className="sl-wrap" role="img" aria-label="A person asleep at night while a customer chat on their phone gets answered">
    <span className="sl-ripple" aria-hidden>
      {RINGS.map((i) => (
        <span key={i} style={{ "--i": i } as React.CSSProperties} />
      ))}
    </span>
    <div className="sl-frame">
      <div className="sl-stage">
        <div className="sl-floor-lights">
          <span className="sl-light">
            <span className="sl-cat">
              <span className="sl-cat-head" />
            </span>
          </span>
          {light}
        </div>
        <div className="sl-desk sl-desk-right">
          <div className="sl-desk-shadow">{light}</div>
        </div>
        <div className="sl-bed">
          <div className="sl-bed-shadow">
            {light}
            {light}
          </div>
          <div className="sl-bed-head" />
          <div className="sl-cloth">
            {light}
            {light}
            <div className="sl-under">
              <span className="sl-under-head" />
              <span className="sl-under-neck" />
            </div>
            <div className="sl-pillow">
              {light}
              <div className="sl-pillow-shadows">
                <span className="sl-pillow-ear" />
                <span className="sl-pillow-head" />
              </div>
            </div>
            <div className="sl-boy">
              <span className="sl-shoulder" />
              <span className="sl-neck" />
              <span className="sl-ears" />
              <div className="sl-head">
                <span className="sl-nose" />
                <span className="sl-eyebrows">
                  <span className="sl-eyebrow" />
                  <span className="sl-eyebrow" />
                </span>
                <span className="sl-eyes" />
                <span className="sl-mouth" />
              </div>
              <div className="sl-hair">
                <span />
                <span className="sl-keen" />
                <span className="sl-keen" />
                <span className="sl-keen" />
                <span className="sl-keen" />
                <span className="sl-keen" />
                <span />
                <span />
              </div>
            </div>
          </div>
          <div className="sl-quilt">
            <div className="sl-quilt-top">
              {light}
              {light}
              {light}
              {light}
            </div>
            <div className="sl-quilt-bottom">
              {light}
              {light}
            </div>
          </div>
        </div>
        <div className="sl-shoes">
          <span className="sl-shoe" />
          <span className="sl-shoe" />
        </div>
        <div className="sl-desk sl-desk-left">
          <div className="sl-lamp">
            <span className="sl-bulb" />
          </div>
          <span className="sl-phone" />
        </div>
        <div className="sl-chat" aria-hidden>
          <span className="sl-bubble sl-ask">
            <i />
            <i />
            <i />
          </span>
          <span className="sl-bubble sl-reply">
            <svg viewBox="0 0 26 26">
              <path d="M6 13.5l4.6 4.6L20 8.5" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        </div>
      </div>
    </div>
    </div>
  );
}
