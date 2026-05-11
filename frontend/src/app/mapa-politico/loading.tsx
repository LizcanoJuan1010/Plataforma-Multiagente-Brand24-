export default function MapaPoliticoLoading() {
  return (
    <div className="max-w-7xl mx-auto space-y-6 animate-pulse">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="h-8 w-72 bg-gray-200 dark:bg-[#1e3054] rounded" />
          <div className="h-4 w-96 bg-gray-100 dark:bg-[#162036] rounded" />
        </div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 h-[500px] bg-gray-100 dark:bg-[#162036] rounded-3xl" />
        <div className="h-[500px] bg-gray-100 dark:bg-[#162036] rounded-3xl" />
      </div>
    </div>
  );
}
