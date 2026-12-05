import type { CSSProperties } from "react";
import { inkOn } from "../lib/brandData";
import type { TeamBrand } from "../lib/brandData";
import { initials } from "../lib/playerPhoto";
import { STATUS_LABEL } from "../lib/teamHub";
import type { PlayerInfo } from "../lib/teamHub";
import "../styles/playercard.css";

/** What the card reads from a player (the roster's whole player fits). */
export type CardPlayer = Pick<PlayerInfo, "firstName" | "lastName" | "jersey" | "positions" | "grade" | "gradYear" | "height" | "weight" | "status" | "photo" | "starter">;

/** "Class of 2031", else the grade ("7th"), else nothing. */
export const classOf = (p: Pick<PlayerInfo, "grade" | "gradYear">) => (p.gradYear ? `Class of ${p.gradYear}` : p.grade.trim());

/** What the card says about a player, as plain words (also its accessible name). */
export function cardWords(p: CardPlayer): string {
  const name = `${p.firstName} ${p.lastName}`.trim() || "Player";
  return [p.jersey ? `${name}, number ${p.jersey}` : name, p.positions, classOf(p), p.starter ? "Starter" : ""].filter(Boolean).join(", ");
}

/**
 * The player card: team band, the picture with the big number and the Starter
 * tag, name, positions and the few facts a coach looks for. The roster's
 * profile shows it live as the coach types and Print card prints this same
 * markup, so what is on screen is what comes out. Sizes are in `em`, so the
 * card scales with the font size it is given (screen, phone or paper).
 */
export function PlayerCardView({ player, brand, className }: { player: CardPlayer; brand: TeamBrand; className?: string }) {
  const style = { "--pc-a": brand.primary, "--pc-b": brand.secondary, "--pc-ink": inkOn(brand.primary), "--pc-b-ink": inkOn(brand.secondary) } as CSSProperties;
  const cls = classOf(player);
  return (
    <article className={`pc${className ? ` ${className}` : ""}`} style={style} aria-label={cardWords(player)}>
      <header className="pc-top">
        {brand.logo && <img src={brand.logo} alt="" className="pc-logo" />}
        <span className="pc-team">{brand.name.trim() || "GridIronVault"}</span>
        {player.status !== "active" && <span className="pc-status">{STATUS_LABEL[player.status]}</span>}
      </header>
      <div className="pc-photo">
        {player.photo ? <img src={player.photo} alt="" /> : <span aria-hidden="true">{initials(player.firstName, player.lastName)}</span>}
        <b className="pc-num" aria-hidden="true">
          {player.jersey ? <i>#</i> : null}
          {player.jersey || "–"}
        </b>
        {player.starter && <em className="pc-starter">Starter</em>}
      </div>
      <h3 className="pc-name">
        <span>{player.firstName || "First"}</span>
        <b>{player.lastName || "Last"}</b>
      </h3>
      <p className="pc-pos">{player.positions || "Position"}</p>
      <dl className="pc-facts">
        <div>
          <dt>Class</dt>
          <dd>{cls.replace(/^Class of /, "") || "–"}</dd>
        </div>
        <div>
          <dt>Height</dt>
          <dd>{player.height || "–"}</dd>
        </div>
        <div>
          <dt>Weight</dt>
          <dd>{player.weight || "–"}</dd>
        </div>
      </dl>
    </article>
  );
}

/** Cards for paper: nothing on screen, four to a letter page when printed (inside a `PagePreview`). */
export function PlayerCardSheet({ players, brand }: { players: CardPlayer[]; brand: TeamBrand }) {
  return (
    <div className="pc-sheet" aria-hidden="true">
      {players.map((p, i) => (
        <PlayerCardView key={i} player={p} brand={brand} />
      ))}
    </div>
  );
}
