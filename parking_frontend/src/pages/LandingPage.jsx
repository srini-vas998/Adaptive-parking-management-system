import { useNavigate } from "react-router-dom";
import { ArrowRight, Car, Zap, Sparkles } from "lucide-react";

export default function LandingPage() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-[#050810] text-white overflow-x-hidden">

      {/* ── Rich background ── */}
      <div className="fixed inset-0 pointer-events-none select-none">
        {/* grid */}
        <div
          className="absolute inset-0 opacity-[0.03]"
          style={{
            backgroundImage:
              "linear-gradient(#3b82f6 1px, transparent 1px), linear-gradient(90deg, #3b82f6 1px, transparent 1px)",
            backgroundSize: "60px 60px",
          }}
        />
        {/* glowing orbs */}
        <div className="absolute top-[-120px] left-1/2 -translate-x-1/2 w-[1000px] h-[700px] rounded-full bg-blue-700/10 blur-[140px]" />
        <div className="absolute top-1/3 -left-40 w-[500px] h-[500px] rounded-full bg-cyan-600/8 blur-[120px]" />
        <div className="absolute bottom-0 right-0 w-[500px] h-[500px] rounded-full bg-purple-700/10 blur-[120px]" />
        <div className="absolute bottom-1/4 left-1/3 w-[300px] h-[300px] rounded-full bg-teal-600/6 blur-[100px]" />
        {/* floating dots */}
        {[
          { top:"8%", left:"12%", size:3, delay:"0s", color:"#3b82f6" },
          { top:"20%", left:"78%", size:2, delay:"0.8s", color:"#a78bfa" },
          { top:"45%", left:"6%",  size:2.5, delay:"1.4s", color:"#22d3ee" },
          { top:"60%", left:"88%", size:3, delay:"0.3s", color:"#3b82f6" },
          { top:"75%", left:"25%", size:2, delay:"1.8s", color:"#818cf8" },
          { top:"85%", left:"65%", size:2.5, delay:"0.6s", color:"#60a5fa" },
          { top:"32%", left:"50%", size:1.5, delay:"2s",  color:"#a5f3fc" },
        ].map((d, i) => (
          <span
            key={i}
            className="absolute rounded-full animate-pulse"
            style={{
              top: d.top, left: d.left,
              width: d.size*3, height: d.size*3,
              background: d.color,
              opacity: 0.35,
              animationDelay: d.delay,
            }}
          />
        ))}
      </div>

      {/* ── Navbar ── */}
      <header className="relative z-20 flex items-center justify-between px-8 py-5 border-b border-white/5 backdrop-blur-md">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-blue-600/20 border border-blue-500/30 shadow-lg shadow-blue-500/10">
            <Car size={20} className="text-blue-400" />
          </div>
          <span className="font-bold text-xl tracking-tight">APMS</span>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate("/login")}
            className="text-sm text-gray-300 hover:text-white px-4 py-2 rounded-lg hover:bg-white/5 transition-all"
          >
            Sign In
          </button>
        </div>
      </header>

      {/* ── Hero ── */}
      <section className="relative z-10 text-center pt-28 pb-20 px-6">
        {/* pill badge */}
        <div className="inline-flex items-center gap-2 bg-gradient-to-r from-blue-900/40 to-purple-900/40 border border-blue-600/30 rounded-full px-5 py-2 text-xs text-blue-300 font-semibold mb-10 shadow-lg shadow-blue-900/20 backdrop-blur-sm">
          <Sparkles size={12} className="text-yellow-400" />
          AI-Powered · Real-Time Detection · Smart Navigation
          <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse ml-1" />
        </div>

        {/* headline */}
        <h1 className="text-5xl sm:text-7xl lg:text-8xl font-black leading-[1.07] tracking-tight max-w-5xl mx-auto">
          Your Spot.{" "}
          <span
            className="bg-clip-text text-transparent"
            style={{ backgroundImage: "linear-gradient(135deg,#60a5fa 0%,#818cf8 40%,#e879f9 80%,#f472b6 100%)" }}
          >
            Instantly.
          </span>
          <br />
          <span className="text-white/90">Effortlessly.</span>
        </h1>

        {/* tagline */}
        <p className="text-gray-400 text-lg sm:text-xl mt-7 max-w-2xl mx-auto leading-relaxed font-light">
          The city doesn't wait — neither should you.{" "}
          <span className="text-blue-400 font-medium">APMS</span> finds, reserves, and
          guides you to a free slot before you even reach the lot.
        </p>

        {/* single CTA */}
        <div className="flex justify-center mt-12">
          <button
            onClick={() => navigate("/signup")}
            className="group relative overflow-hidden flex items-center gap-3 text-base font-bold px-10 py-4 rounded-2xl text-white shadow-2xl shadow-blue-700/40 transition-all active:scale-95"
            style={{ background: "linear-gradient(135deg,#2563eb 0%,#7c3aed 60%,#db2777 100%)" }}
          >
            {/* shimmer */}
            <span className="absolute inset-0 w-full h-full bg-white/10 -skew-x-12 translate-x-[-120%] group-hover:translate-x-[120%] transition-transform duration-700 pointer-events-none" />
            <Zap size={18} className="fill-yellow-300 text-yellow-300 flex-shrink-0" />
            Get Started Free
            <ArrowRight size={18} className="group-hover:translate-x-1 transition-transform" />
          </button>
        </div>

      </section>
    </div>
  );
}
