import { useAuth } from './useAuth.jsx';
import { Empty, FanName } from './ui.jsx';

export default function Leaderboard({ rows }) {
  const { user } = useAuth();
  if (!rows.length) return <Empty icon="🥇" title="No scores yet" hint="Predict an over. Points land when the over ends." />;
  return (
    <section className="card">
      <h3>Leaderboard</h3>
      <table className="lb">
        <caption className="sr-only">Prediction leaderboard</caption>
        <thead><tr><th scope="col">#</th><th scope="col">Fan</th><th scope="col" className="num">Correct</th><th scope="col" className="num">Pts</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.userId} className={user?.id === r.userId ? 'me' : ''}>
              <td>{r.rank}</td><td><FanName name={r.name} />{user?.id === r.userId ? ' (you)' : ''}</td>
              <td className="num">{r.correct}/{r.predictions}</td><td className="num"><b>{r.points}</b></td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
