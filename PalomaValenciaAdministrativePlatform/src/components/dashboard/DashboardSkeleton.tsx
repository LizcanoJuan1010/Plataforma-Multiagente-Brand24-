import { Skeleton } from "@/components/ui/Skeleton";

export function DashboardSkeleton() {
  return (
    <div className="space-y-6 pb-12 font-sans px-2 animate-fade-in">
      {/* NavbarTabs skeleton */}
      <div className="w-full flex items-center space-x-2 p-1.5 bg-white/40 dark:bg-[#0f1729] rounded-2xl border border-white/60 dark:border-[#1e3054] mb-8">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-10 w-24 rounded-xl" />
        ))}
      </div>

      {/* Header skeleton */}
      <div className="flex flex-col md:flex-row md:justify-between md:items-end gap-4">
        <div>
          <Skeleton className="h-10 w-96 rounded-xl mb-2" />
          <Skeleton className="h-4 w-64 rounded-lg" />
        </div>
        <div className="flex space-x-3">
          <Skeleton className="h-12 w-36 rounded-xl" />
          <Skeleton className="h-12 w-44 rounded-xl" />
        </div>
      </div>

      {/* Stats Cards skeleton */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mt-8">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="p-6 rounded-3xl border border-gray-100/50 dark:border-[#1e3054] bg-white/80 dark:bg-[#162036]">
            <div className="flex justify-between items-start mb-4">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-10 w-10 rounded-2xl" />
            </div>
            <Skeleton className="h-10 w-32 mt-1" />
            <Skeleton className="h-3 w-40 mt-3" />
          </div>
        ))}
      </div>

      {/* Distribution section skeleton */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mt-8">
        <div className="lg:col-span-2 bg-white/60 dark:bg-[#162036] rounded-[32px] p-8 border border-white dark:border-[#1e3054]">
          <Skeleton className="h-6 w-64 mb-8" />
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="p-5 rounded-3xl border border-gray-100 dark:border-[#1e3054]">
                <Skeleton className="h-3 w-16 mb-2" />
                <Skeleton className="h-8 w-20 mt-2" />
                <Skeleton className="h-1.5 w-full mt-4 rounded-full" />
                <Skeleton className="h-2 w-12 mt-2 ml-auto" />
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-[32px] p-8 border border-gray-100/50 dark:border-[#1e3054] bg-white/60 dark:bg-[#162036]">
          <Skeleton className="h-6 w-48 mb-2" />
          <Skeleton className="h-4 w-full mb-8" />
          <div className="space-y-4">
            <Skeleton className="h-20 w-full rounded-2xl" />
            <Skeleton className="h-20 w-full rounded-2xl" />
          </div>
          <Skeleton className="h-12 w-full rounded-xl mt-6" />
        </div>
      </div>
    </div>
  );
}

export function ModuleDashboardSkeleton() {
  return (
    <div className="space-y-6 pb-12 font-sans px-2 animate-fade-in">
      {/* NavbarTabs skeleton */}
      <div className="w-full flex items-center space-x-2 p-1.5 bg-white/40 dark:bg-[#0f1729] rounded-2xl border border-white/60 dark:border-[#1e3054] mb-8">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-10 w-24 rounded-xl" />
        ))}
      </div>

      {/* Header skeleton */}
      <div className="flex flex-col md:flex-row md:justify-between md:items-end gap-4">
        <div>
          <Skeleton className="h-10 w-64 rounded-xl mb-2" />
          <Skeleton className="h-4 w-48 rounded-lg" />
        </div>
        <div className="flex space-x-2">
          <Skeleton className="h-11 w-11 rounded-xl" />
          <Skeleton className="h-11 w-11 rounded-xl" />
        </div>
      </div>

      {/* Stats Cards skeleton */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-6">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="p-6 rounded-3xl border border-gray-100/50 dark:border-[#1e3054] bg-white/80 dark:bg-[#162036]">
            <div className="flex justify-between items-start mb-4">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-10 w-10 rounded-2xl" />
            </div>
            <Skeleton className="h-10 w-32 mt-1" />
            <Skeleton className="h-3 w-40 mt-3" />
          </div>
        ))}
      </div>

      {/* Content area skeleton */}
      <div className="bg-white/40 dark:bg-[#0f1729] rounded-[32px] border border-white/60 dark:border-[#1e3054] overflow-hidden min-h-[600px] mt-4 p-6 md:p-10">
        <Skeleton className="h-12 w-full rounded-2xl mb-8" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-8">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="rounded-[35px] p-7 border border-gray-100 dark:border-[#1e3054] bg-white dark:bg-[#162036] min-h-[460px] flex flex-col">
              <div className="flex items-center justify-between mb-6">
                <Skeleton className="h-6 w-16 rounded-full" />
                <Skeleton className="h-3 w-24" />
              </div>
              <div className="flex flex-col items-center mb-8 flex-1">
                <Skeleton className="w-24 h-24 rounded-[30px] mb-5" />
                <Skeleton className="h-7 w-48 mb-2" />
                <Skeleton className="h-5 w-20 rounded-full" />
              </div>
              <Skeleton className="h-16 w-full rounded-2xl mb-3" />
              <Skeleton className="h-16 w-full rounded-2xl mb-8" />
              <Skeleton className="h-14 w-full rounded-3xl" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
