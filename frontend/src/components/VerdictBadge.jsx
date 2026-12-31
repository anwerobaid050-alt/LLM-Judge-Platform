function VerdictBadge({ verdict }) {
  if (!verdict) return null;

  return (
    <span className={`verdict-badge verdict-${verdict}`}>
      {verdict.replace('_', ' ')}
    </span>
  );
}

export default VerdictBadge;
