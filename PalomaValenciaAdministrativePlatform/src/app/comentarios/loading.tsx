export default function ComentariosLoading() {
  return (
    <div className="space-y-6 pb-12 px-2 animate-pulse">
      {/* Header skeleton */}
      <div className="flex flex-col md:flex-row md:justify-between md:items-end gap-4">
        <div>
          <div className="flex items-center space-x-3 mb-2">
            <div className="w-9 h-9 rounded-lg bg-gray-200 dark:bg-[#1c2a47]" />
            <div className="h-3 w-32 bg-gray-200 dark:bg-[#1c2a47] rounded" />
          </div>
          <div className="h-10 w-80 bg-gray-200 dark:bg-[#1c2a47] rounded-xl mb-2" />
          <div className="h-4 w-64 bg-gray-100 dark:bg-[#162036] rounded-lg" />
        </div>
        <div className="h-12 w-48 bg-gray-200 dark:bg-[#1c2a47] rounded-2xl" />
      </div>

      {/* Stats skeleton */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <div
            key={i}
            className="p-6 rounded-3xl bg-white dark:bg-[#162036] border border-gray-100 dark:border-[#1e3054]"
          >
            <div className="flex justify-between items-start mb-4">
              <div className="h-3 w-28 bg-gray-200 dark:bg-[#1c2a47] rounded" />
              <div className="w-10 h-10 rounded-2xl bg-gray-100 dark:bg-[#1c2a47]" />
            </div>
            <div className="h-10 w-16 bg-gray-200 dark:bg-[#1c2a47] rounded-xl" />
            <div className="h-3 w-32 bg-gray-100 dark:bg-[#162036] rounded mt-3" />
          </div>
        ))}
      </div>

      {/* Search skeleton */}
      <div className="h-14 bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054]" />

      {/* Card skeletons */}
      {Array.from({ length: 6 }).map((_, i) => (
        <div
          key={i}
          className="bg-white dark:bg-[#162036] rounded-[32px] border border-gray-100 dark:border-[#1e3054] p-6 md:p-8 flex items-center gap-5"
        >
          <div className="w-14 h-14 rounded-2xl bg-gray-200 dark:bg-[#1c2a47] flex-shrink-0" />
          <div className="flex-1 space-y-2">
            <div className="h-5 w-48 bg-gray-200 dark:bg-[#1c2a47] rounded-lg" />
            <div className="flex gap-2">
              <div className="h-5 w-20 bg-gray-100 dark:bg-[#0f1729] rounded-full" />
              <div className="h-5 w-28 bg-gray-100 dark:bg-[#0f1729] rounded" />
            </div>
          </div>
          <div className="w-8 h-8 rounded-full bg-gray-200 dark:bg-[#1c2a47]" />
        </div>
      ))}
    </div>
  );
}
