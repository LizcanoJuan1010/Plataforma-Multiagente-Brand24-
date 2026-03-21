export default function ActoresLoading() {
  return (
    <div className="space-y-8 animate-pulse">
      {/* Header skeleton */}
      <div className="flex items-center gap-3">
        <div className="w-12 h-12 rounded-2xl bg-gray-200 dark:bg-[#1c2a47]" />
        <div className="space-y-2">
          <div className="h-8 w-64 bg-gray-200 dark:bg-[#1c2a47] rounded-xl" />
          <div className="h-4 w-40 bg-gray-100 dark:bg-[#162036] rounded-lg" />
        </div>
      </div>

      {/* Subtitle skeleton */}
      <div className="flex items-center gap-3">
        <div className="w-1.5 h-6 bg-gray-200 dark:bg-[#1c2a47] rounded-full" />
        <div className="h-3 w-60 bg-gray-100 dark:bg-[#162036] rounded" />
      </div>

      {/* 5 Module card skeletons */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <div
            key={i}
            className="bg-[#0f1729] border border-[#1e3054] rounded-[32px] p-7 min-h-[280px] flex flex-col justify-between relative overflow-hidden"
          >
            {/* Icon placeholder */}
            <div>
              <div className="w-16 h-16 rounded-2xl bg-[#1c2a47] mb-5" />
              <div className="h-6 w-24 bg-[#1c2a47] rounded-lg mb-2" />
              <div className="h-4 w-20 bg-[#162036] rounded" />
            </div>

            {/* Bottom placeholder */}
            <div className="space-y-3 mt-6">
              <div className="h-3 w-28 bg-[#162036] rounded" />
              <div className="h-[2px] bg-[#1e3054] rounded-full" />
              <div className="flex justify-between items-center">
                <div className="h-3 w-24 bg-[#162036] rounded" />
                <div className="w-8 h-8 rounded-xl bg-[#162036]" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
