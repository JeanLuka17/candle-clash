import { useCallback, useEffect, useState } from "react";
import { Crown, RefreshCw, Trophy } from "lucide-react";
import type { PublicKey } from "@solana/web3.js";
import { sfx } from "../lib/fx";
import type { Player } from "../lib/game";
import { numLocale, t } from "../lib/i18n";
import { fetchLeaderboard, rankRows, type LeaderRow } from "../lib/leaderboard";
import "../styles/lobby.css";

type Props = {
  wallet: PublicKey;
  /** The connected player's live state (fresher than the list's read). */
  player: Player;
};

const REFRESH_MS = 30_000;
const short = (k: PublicKey) => `${k.toBase58().slice(0, 4)}…${k.toBase58().slice(-4)}`;

/** Players of this program ranked by wins, read from their Player accounts. */
export function Leaderboard({ wallet, player }: Props) {
  const es = numLocale() === "es";
  const [rows, setRows] = useState<LeaderRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await fetchLeaderboard());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const id = setInterval(load, REFRESH_MS);
    return () => clearInterval(id);
  }, [load]);

  // My row from the live Player, so a duel that just settled shows at once.
  const me: LeaderRow = {
    wallet,
    wins: player.wins,
    losses: player.losses,
    draws: Math.max(0, player.duels_played - player.wins - player.losses),
    played: player.duels_played,
    winRate: player.duels_played > 0 ? player.wins / player.duels_played : null,
  };
  const ranked = rows
    ? rankRows([...rows.filter((r) => !r.wallet.equals(wallet)), me]).filter(
        (r) => r.played > 0 || r.wallet.equals(wallet),
      )
    : null;
  const pct = (r: LeaderRow) =>
    r.winRate === null
      ? "—"
      : (r.winRate * 100).toLocaleString(numLocale(), { maximumFractionDigits: 0 }) + " %";

  return (
    <section className="cc-lobby cc-rank" aria-labelledby="rank-title">
      <header className="cc-lobby-head">
        <h2 id="rank-title"><Trophy aria-hidden />{t("rank.title")}</h2>
        <button className="cc-text" onClick={() => { sfx.tap(); load(); }} disabled={loading}>
          <RefreshCw size={15} className={loading ? "cc-spin" : ""} aria-hidden />
          {loading ? t("rank.loading") : t("rank.refresh")}
        </button>
      </header>
      <p className="cc-note">{t("rank.what")}</p>
      {error && <p className="cc-lobby-warn" role="alert">{t("rank.error", { msg: error })}</p>}
      {ranked && (
        <>
          <ol className="cc-podium" aria-label={es ? "Podio" : "Podium"}>
            {[0, 1, 2].map((i) => {
              const leader = ranked[i]?.played ? ranked[i] : null;
              const mine = leader?.wallet.equals(wallet);
              return (
                <li key={i} className="cc-place" data-vacant={!leader} aria-current={mine || undefined}>
                  <div className="cc-crest" aria-hidden>
                    {i === 0 && <Crown />}
                    <span>{i + 1}</span>
                  </div>
                  <strong title={leader?.wallet.toBase58()}>
                    {leader ? (mine ? t("rank.you") : short(leader.wallet)) : (es ? "Libre" : "Open")}
                  </strong>
                  <div className="cc-plinth">
                    <b>{leader ? leader.wins.toLocaleString(numLocale()) : "—"}</b>
                    {leader?.wins === 1 ? (es ? "Victoria" : "Win") : t("rank.wins.title")}
                  </div>
                </li>
              );
            })}
          </ol>
          <div className="cc-rank__scroll">
            <table aria-label={t("rank.title")}>
              <thead>
                <tr>
                  <th>#</th>
                  <th>{t("rank.player")}</th>
                  <th title={t("rank.wins.title")}>{t("rank.wins")}</th>
                  <th title={t("rank.losses.title")}>{t("rank.losses")}</th>
                  <th title={t("rank.draws.title")}>{t("rank.draws")}</th>
                  <th title={t("rank.rate.title")}>{t("rank.rate")}</th>
                </tr>
              </thead>
              <tbody>
                {ranked.map((r, i) => {
                  const mine = r.wallet.equals(wallet);
                  return (
                    <tr key={r.wallet.toBase58()} aria-current={mine || undefined}>
                      <td>{i + 1}</td>
                      <td title={r.wallet.toBase58()}>
                        <span className="cc-address">{short(r.wallet)}</span>
                        {mine && <span className="cc-you">{t("rank.you")}</span>}
                      </td>
                      <td>{r.wins}</td>
                      <td>{r.losses}</td>
                      <td>{r.draws}</td>
                      <td>{pct(r)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
      {ranked?.length === 1 && <p className="cc-note">{t("rank.alone")}</p>}
    </section>
  );
}
