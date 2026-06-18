export default function LiveBadge({ status }) {
  if (status === 'connected') {
    return (
      <span className="badge-live">
        <span className="relative flex h-2 w-2">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-green-500" />
        </span>
        LIVE
      </span>
    );
  }
  if (status === 'error') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-yellow-400 bg-yellow-400/10 px-2 py-1 rounded-full">
        <span className="w-2 h-2 rounded-full bg-yellow-400" />
        ERROR
      </span>
    );
  }
  return (
    <span className="badge-offline">
      <span className="w-2 h-2 rounded-full bg-gray-500" />
      OFFLINE
    </span>
  );
}
