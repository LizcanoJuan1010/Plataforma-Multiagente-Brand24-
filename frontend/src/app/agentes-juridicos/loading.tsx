export default function AgentesJuridicosLoading() {
  return (
    <div className="max-w-7xl mx-auto space-y-6 animate-pulse">
      <div className="space-y-2">
        <div className="h-8 w-56 bg-gray-200/60 dark:bg-[#1c2a47] rounded-xl" />
        <div className="h-4 w-80 bg-gray-200/60 dark:bg-[#1c2a47] rounded-lg" />
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-24 bg-gray-200/60 dark:bg-[#1c2a47] rounded-2xl" />
        ))}
      </div>
      <div className="space-y-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="h-20 bg-gray-200/60 dark:bg-[#1c2a47] rounded-2xl" />
        ))}
      </div>
    </div>
  );
}
