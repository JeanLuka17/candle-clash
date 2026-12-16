import { useCallback, useEffect, useState } from "react";
import type { PublicKey } from "@solana/web3.js";
import type { Player } from "../lib/game";
import { numLocale, t } from "../lib/i18n";
import { fetchLeaderboard, rankRows, type LeaderRow } from "../lib/leaderboard";

type Props = {
  wallet: PublicKey;
  /** The connected player's live state (fresher than the list's read). */
  player: Player;
};

const REFRESH_MS = 30_000;
const short = (k: PublicKey) => `${k.toBase58().slice(0, 4)}…${k.toBase58().slice(-4)}`;

/** Players of this program ranked by wins, read from their Player accounts. */
export function Leaderboard({ wallet, player }: Props) {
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
    <section className="panel leaderboard">
      <div className="panel__head">
        <h3>{t("rank.title")}</h3>
        <button className="btn btn--link" onClick={load} disabled={loading}>
          {loading ? t("rank.loading") : t("rank.refresh")}
        </button>
      </div>
      <p className="muted small">{t("rank.what")}</p>
      {error && <p className="warn small">{t("rank.error", { msg: error })}</p>}
      {!ranked && !error && <p className="muted">{t("rank.loading")}</p>}
      {ranked && (
        <div className="leaderboard__scroll">
          <table className="leaderboard__table">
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
                  <tr key={r.wallet.toBase58()} className={mine ? "is-me" : ""} aria-current={mine ? "true" : undefined}>
                    <td>{i + 1}</td>
                    <td title={r.wallet.toBase58()}>
                      <span className="leaderboard__addr">{short(r.wallet)}</span>
                      {mine && <span className="leaderboard__you">{t("rank.you")}</span>}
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
      )}
      {ranked && ranked.length === 1 && <p className="muted small">{t("rank.alone")}</p>}
    </section>
  );
}
