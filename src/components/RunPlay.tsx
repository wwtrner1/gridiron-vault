import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useDialogFocus } from "../lib/dialogFocus";
import { FieldBackground } from "../lib/field";
import { drawOrder, MarkerDefs, NodeLayer, strokeColors } from "../lib/render";
import { repLine, repText } from "../lib/breakdown";
import type { FilmRep } from "../lib/breakdown";
import { filmLinkFrom } from "../lib/filmNotes";
import { lazyPage } from "../lib/lazyPage";
import { usePace } from "../lib/filmView";
import { PACES, RATES, rateLabel } from "../lib/pace";
import type { PaceId, Rate } from "../lib/pace";
import { ballAt, buildTimeline, clock, isFilmLink, linkAt, parseClock, positionsAt } from "../lib/runPlay";
import { CANVAS_H, CANVAS_W } from "../lib/types";
import type { Scene } from "../lib/types";
import { Icon } from "./Icon";
import { FilmNotes } from "./FilmNotes";
import "../styles/filmnotes.css";

// Auto Mask and the marks load the first time a coach marks up a frame, so none of it is in the first download.
const FrameMarkup = lazyPage(() => import("./FrameMarkup"), "FrameMarkup");

/**
 * Run play with video, from the Grid1ron Design canvas: the play animates
 * from the snap, a timeline marks the snap and the throw, and a clip can
 * run in time with it once the coach marks the snap. Running a play never
 * changes the saved diagram.
 */
export function RunPlay({
  scene,
  name,
  onFilm,
  onCoverage,
  onTeach,
  onClose,
}: {
  scene: Scene;
  name: string;
  /** Saves the film link and snap mark onto the play. */
  onFilm: (film: Scene["film"]) => void;
  /** Opens the Coverage check: the same play against a live defense. */
  onCoverage?: () => void;
  /** Opens the Film Room: the same play as a step-by-step lesson. */
  /** Opens the Film Room; with a rep, the lesson is about that rep on film. */
  onTeach?: (rep?: FilmRep) => void;
  onClose: () => void;
}) {
  const { pace, setPace } = usePace(true);
  const tl = useMemo(() => buildTimeline(scene, pace), [scene, pace]);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<Rate>(1);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [notesOn, setNotesOn] = useState(false);
  const [marking, setMarking] = useState(false);
  const [videoName, setVideoName] = useState("");
  const [sync, setSync] = useState(true);
  const [linkDraft, setLinkDraft] = useState(scene.film?.link ?? "");
  const [linkError, setLinkError] = useState("");
  const snapAt = scene.film?.snapAt ?? 0;
  const reps = scene.film?.reps ?? [];
  const video = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const tRef = useRef(0);
  tRef.current = t;

  // Free the local clip when leaving.
  useEffect(() => () => void (videoUrl && URL.revokeObjectURL(videoUrl)), [videoUrl]);

  // Focus moves in, Tab stays inside, Escape goes back to drawing and focus returns to the Run play button.
  const panel = useRef<HTMLDivElement>(null);
  useDialogFocus(panel, onClose);

  // The clock: the drawing leads, the clip follows when synced.
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const next = tRef.current + ((now - last) / 1000) * speed;
      last = now;
      if (next >= tl.duration) {
        setT(tl.duration);
        setPlaying(false);
        video.current?.pause();
        return;
      }
      setT(next);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, tl.duration]);

  const linked = sync && videoUrl && video.current;
  const seekVideo = (time: number) => {
    if (linked) video.current!.currentTime = Math.max(0, snapAt + time);
  };

  const run = () => {
    const start = t >= tl.duration ? 0 : t;
    setT(start);
    if (linked) {
      video.current!.playbackRate = speed;
      seekVideo(start);
      void video.current!.play();
    }
    setPlaying(true);
  };
  const pause = () => {
    setPlaying(false);
    video.current?.pause();
  };

  const at = positionsAt(scene, tl, t);
  const ball = ballAt(tl, at, t);
  const ordered = drawOrder(scene.nodes);

  const attach = (file: File) => {
    if (!file.type.startsWith("video/")) return;
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    setVideoUrl(URL.createObjectURL(file));
    setVideoName(file.name);
  };
  const saveLink = () => {
    // Hudl's embed code is fine to paste: only the address inside it is kept.
    const v = filmLinkFrom(linkDraft);
    if (v && !isFilmLink(v)) return setLinkError("Paste a Hudl, YouTube or GameChanger link that starts with https://.");
    setLinkError("");
    if (v !== linkDraft) setLinkDraft(v);
    onFilm({ ...scene.film, link: v || undefined });
  };

  return (
    <div className="rp" role="dialog" aria-modal="true" aria-labelledby="rp-h" ref={panel} tabIndex={-1}>
      <header className="rp-top">
        <h2 id="rp-h">
          Run play <span>{name || "Untitled play"}</span>
        </h2>
        {onCoverage && (
          <button type="button" className="btn btn-outline-dark btn-sm rp-cov" onClick={onCoverage}>
            Run it against a defense
          </button>
        )}
        {onTeach && (
          <button type="button" className={`btn btn-outline-dark btn-sm${onCoverage ? "" : " rp-cov"}`} onClick={() => onTeach()}>
            Teach it in the Film Room
          </button>
        )}
        <button type="button" className="btn btn-outline-dark btn-sm" onClick={onClose}>
          Back to drawing
        </button>
      </header>

      <div className="rp-body">
        <div className="rp-left">
          <div className="rp-field">
            <svg viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`} role="img" aria-label={`${name || "Play"} running, ${t.toFixed(1)} seconds after the snap`}>
              <MarkerDefs colors={strokeColors(scene.nodes)} />
              <FieldBackground view={scene.view} losY={scene.losY} turned={scene.pov === "defense"} />
              {ordered.map((n) => {
                if (n.kind !== "player") return <NodeLayer key={n.id} node={n} opacity={0.35} />;
                const p = at.get(n.id) ?? n;
                return <NodeLayer key={n.id} node={{ ...n, x: p.x, y: p.y }} />;
              })}
              {ball && <ellipse cx={ball.x} cy={ball.y} rx={11} ry={7} fill="#7A5230" stroke="#41290F" strokeWidth={2} />}
            </svg>
            <span className="rp-clock">
              {t.toFixed(1)} S · {speed}X
            </span>
          </div>

          <div className="rp-bar">
            {playing ? (
              <button type="button" className="btn btn-primary btn-sm" onClick={pause}>
                Pause
              </button>
            ) : (
              <button type="button" className="btn btn-primary btn-sm" onClick={run}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M7 5v14l12-7z" />
                </svg>
                Run play
              </button>
            )}
            <div className="rp-speed" role="group" aria-label="Speed">
              {RATES.map((s) => (
                <button
                  key={s}
                  type="button"
                  className={speed === s ? "is-on" : ""}
                  aria-pressed={speed === s}
                  onClick={() => {
                    setSpeed(s);
                    if (video.current) video.current.playbackRate = s;
                  }}
                >
                  {rateLabel(s)}
                </button>
              ))}
            </div>
            <label className="rp-pace">
              <span>Player speed</span>
              <select
                value={pace}
                aria-label="Player speed"
                title={PACES.find((p) => p.id === pace)?.hint}
                onChange={(e) => {
                  const next = e.target.value as PaceId;
                  setPace(next);
                  // A shorter or longer play keeps the same place in it: the clock never sits past the end.
                  setT((x) => Math.min(x, buildTimeline(scene, next).duration));
                }}
              >
                {PACES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} · {p.yps} yd/s
                  </option>
                ))}
              </select>
            </label>
            <div className="rp-time">
              <input
                type="range"
                min={0}
                max={tl.duration}
                step={0.01}
                value={t}
                aria-label="Time after the snap"
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setT(v);
                  seekVideo(v);
                }}
              />
              <span className="rp-mark" style={{ left: "0%" }}>
                SNAP
              </span>
              {tl.throwAt !== null && (
                <span className="rp-mark" style={{ left: `${(tl.throwAt / tl.duration) * 100}%` }}>
                  THROW
                </span>
              )}
              <span className="rp-mark is-end">{tl.duration.toFixed(1)} S</span>
            </div>
            <label className="rp-sync">
              <input type="checkbox" checked={sync} onChange={(e) => setSync(e.target.checked)} disabled={!videoUrl} /> Sync to video
            </label>
          </div>
          {tl.tracks.length === 0 && <p className="rp-note">Nobody has a route yet. Draw lines from the players, then run the play.</p>}
        </div>

        <div className="rp-right">
          {notesOn && scene.film?.link && !videoUrl ? (
            <div className="rp-notes">
              <FilmNotes link={scene.film.link} title={name || "This play"} start={snapAt} notes={scene.film.notes ?? []} onChange={(notes) => onFilm({ ...scene.film, notes })} />
            </div>
          ) : (
            <div className="rp-video">
              {videoUrl ? (
                // A clip from the coach's own computer; it has no captions to offer.
                // eslint-disable-next-line jsx-a11y/media-has-caption
                <video ref={video} src={videoUrl} controls playsInline aria-label={`Clip: ${videoName}`} />
              ) : (
                <button type="button" className="rp-empty" onClick={() => fileRef.current?.click()}>
                  <Icon name="upload" size={22} />
                  <span>Attach a practice or game clip from this computer</span>
                </button>
              )}
            </div>
          )}
          <input ref={fileRef} type="file" accept="video/*" hidden onChange={(e) => (e.target.files?.[0] && attach(e.target.files[0]), (e.target.value = ""))} />
          <div className="rp-acts">
            {scene.film?.link && !videoUrl && (
              <button type="button" className="btn btn-outline-dark" aria-expanded={notesOn} onClick={() => setNotesOn((o) => !o)}>
                {notesOn ? "Close film notes" : scene.film.notes?.length ? `Film notes (${scene.film.notes.length})` : "Add film notes"}
              </button>
            )}
            <button type="button" className="btn btn-outline-dark" onClick={() => fileRef.current?.click()}>
              {videoUrl ? "Attach a different video" : "Attach video"}
            </button>
            {videoUrl && (
              <button
                type="button"
                className="btn btn-outline-dark"
                onClick={() => {
                  const s = video.current?.currentTime ?? 0;
                  onFilm({ ...scene.film, snapAt: Math.round(s * 10) / 10 });
                }}
              >
                Mark the snap here
              </button>
            )}
            {videoUrl && (
              <button
                type="button"
                className="btn btn-outline-dark"
                onClick={() => {
                  pause();
                  setMarking(true);
                }}
              >
                Mark up this frame
              </button>
            )}
          </div>
          <p className="rp-note">
            {videoUrl
              ? snapAt
                ? `Snap marked at ${snapAt.toFixed(1)} s. Run the play and the clip plays in time with the drawing.`
                : "Play the clip to the snap, pause, and press Mark the snap here."
              : "Mark the snap once and the clip plays in time with the drawing. Running a play never changes the saved diagram — wristbands still print the static play."}
            {videoUrl && " Clips stay on this computer; attach it again next time."}
          </p>

          <label className="rp-link">
            <span>Hudl or YouTube link</span>
            <input
              className="input"
              type="url"
              placeholder="https://www.hudl.com/… or https://youtu.be/…"
              value={linkDraft}
              onChange={(e) => setLinkDraft(e.target.value)}
              onBlur={saveLink}
            />
          </label>
          {linkError && (
            <p className="rp-error" role="alert">
              {linkError}
            </p>
          )}
          {scene.film?.link && !linkError && (
            <label className="rp-link">
              <span>The snap happens at (m:ss)</span>
              <input
                className="input"
                key={snapAt}
                inputMode="numeric"
                placeholder="1:23"
                defaultValue={snapAt ? clock(snapAt) : ""}
                onBlur={(e) => {
                  const v = e.target.value.trim();
                  const secs = v ? parseClock(v) : 0;
                  if (secs !== null) onFilm({ ...scene.film, snapAt: secs || undefined });
                }}
              />
            </label>
          )}
          {scene.film?.link && !linkError && (
            <a className="rp-open" href={linkAt(scene.film.link, snapAt)} target="_blank" rel="noopener noreferrer">
              Open the film{snapAt ? ` at the snap (${clock(snapAt)})` : ""} ↗
            </a>
          )}
          {reps.length > 0 && (
            <div className="rp-reps" role="group" aria-label="From your film">
              <b>From your film</b>
              <p>{repLine(reps)}</p>
              <ul>
                {reps
                  .slice(-6)
                  .reverse()
                  .map((r, ri) => (
                    <li key={ri}>
                      <span>{repText(r)}</span>
                      {onTeach && (
                        <button type="button" className="rp-rep-teach" aria-label={`Teach ${r.game} rep ${r.n} in the Film Room`} onClick={() => onTeach(r)}>
                          Teach this rep
                        </button>
                      )}
                    </li>
                  ))}
              </ul>
              <button type="button" className="btn btn-outline-dark btn-sm" onClick={() => onFilm({ ...scene.film, reps: undefined })}>
                Clear these reps
              </button>
            </div>
          )}
        </div>
      </div>
      {marking && video.current && (
        <Suspense fallback={null}>
          <FrameMarkup video={video.current} name={name} onClose={() => setMarking(false)} />
        </Suspense>
      )}
    </div>
  );
}
