import React from "react";
import Link from "next/link";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import WhyChooseGoodwill from "@/components/storefront/WhyChooseGoodwill";
import BrandShowcase from "@/components/brands/BrandShowcase";
import ShowroomHotspots from "@/components/storefront/ShowroomHotspots";
import ProductCard from "@/components/storefront/ProductCard";
import { getProducts } from "@/lib/actions";
import { db } from "@/lib/db";
import {
  ShieldCheck,
  Truck,
  MessageSquare,
  PhoneCall,
  MapPin,
  ArrowRight,
  ArrowUpRight,
  Zap,
  Droplets,
  Bath,
  Sparkles,
  Clock,
  BadgePercent,
  MessageCircle,
  Store,
} from "lucide-react";

export const revalidate = 60; // Fast ISR caching (purged automatically on admin updates)

// Showroom hours: Mon–Sat, 8 AM–8 PM IST
function isShopOpen(now = new Date()) {
  const ist = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));
  const hour = ist.getHours();
  return ist.getDay() !== 0 && hour >= 8 && hour < 20;
}

export default async function StorefrontHome() {
  const shopOpen = isShopOpen();

  const staticCategories = [
    {
      name: "Electrical",
      slug: "electrical",
      desc: "Switches, wires, LED, fans, MCB & accessories",
      icon: Zap,

      tint: "from-amber-100/80",
    },
    {
      name: "Plumbing",
      slug: "plumbing",
      desc: "CPVC & UPVC pipes, drainage, fittings, valves",
      icon: Droplets,

      tint: "from-sky-100/80",
    },
    {
      name: "Sanitary Ware",
      slug: "sanitary-ware",
      desc: "Water closets, wash basins, seat covers",
      icon: Sparkles,

      tint: "from-emerald-100/80",
    },
    {
      name: "Bath Fittings",
      slug: "bath-fittings",
      desc: "Mixers, showers, health faucets, angle valves",
      icon: Bath,

      tint: "from-rose-100/80",
    },
  ];

  // Fetch top in-stock featured items and category counts in parallel (<2ms)
  const [featuredProducts, categoryCounts] = await Promise.all([
    getProducts({ inStock: true, limit: 12 }).catch(() => []),
    Promise.all(
      staticCategories.map((cat) =>
        db.product
          .count({
            where: {
              isActive: true,
              category: { OR: [{ slug: cat.slug }, { parent: { slug: cat.slug } }] },
            },
          })
          .catch(() => 0)
      )
    ),
  ]);

  const trustPoints = [
    { icon: BadgePercent, title: "Direct wholesale rates", desc: "Zero middlemen markup" },
    { icon: ShieldCheck, title: "Factory-sealed genuine", desc: "Full brand warranty" },
    { icon: Sparkles, title: "Authorised outlet", desc: "Legrand, Jaquar, Supreme" },
    { icon: Truck, title: "Free local delivery ₹1,000+", desc: "₹80 below ₹1,000 · Local area" },
  ];

  return (
    <div className="flex flex-col min-h-screen bg-paper">
      <Header />

      {/* ───────── Hero ───────── */}
      <section className="relative w-full overflow-hidden hero-backdrop noise text-white">
        <div className="absolute inset-0 hero-grid pointer-events-none" />

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-9 md:pt-12 pb-9 md:pb-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            <div className="lg:col-span-7 flex flex-col gap-6 animate-fade-in">
              <span className="eyebrow eyebrow-light">Authorised Partner Outlet · Est. Kulappully</span>

              <h1 className="text-[2.75rem] leading-[1.02] sm:text-[3.5rem] lg:text-[4.25rem] font-semibold tracking-[-0.035em]">
                Premium hardware,
                <br />
                <span className="font-display italic text-gold-gradient text-[1.12em] leading-none">
                  wholesale price.
                </span>
              </h1>

              <p className="text-slate-300/90 text-base md:text-lg leading-relaxed max-w-xl">
                Genuine electrical, plumbing and sanitary systems — sourced straight from the
                factory and delivered to construction sites across Shoranur, Kulappully and beyond.
              </p>

              <div className="flex flex-col sm:flex-row gap-3 mt-1">
                <Link href="/products" className="btn-gold group/btn">
                  <span>Browse the catalogue</span>
                  <ArrowRight size={16} className="transition-transform group-hover/btn:translate-x-1" />
                </Link>
                <a
                  href="https://wa.me/919744164444"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-outline-light group/wa"
                >
                  <span className="relative flex h-2 w-2 mr-0.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                  </span>
                  <MessageSquare size={16} className="text-emerald-400 group-hover/wa:scale-110 transition-transform" />
                  <span>Get a WhatsApp quote</span>
                </a>
              </div>

              <dl className="grid grid-cols-3 max-w-lg mt-4 pt-6 border-t border-white/10">
                {[
                  ["100%", "Genuine brands"],
                  ["0%", "Middlemen cuts"],
                  ["Same day", "Site dispatch"],
                ].map(([value, label], i) => (
                  <div key={label} className={i > 0 ? "pl-3 sm:pl-6 border-l border-white/10" : "pr-2 sm:pr-4"}>
                    <dt className="text-lg sm:text-2xl md:text-3xl font-semibold tracking-tight text-white whitespace-nowrap">{value}</dt>
                    <dd className="text-[11px] sm:text-xs text-slate-400 mt-1">{label}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="lg:col-span-5 relative">
              {/* Luxury Ambient Lighting Glow */}
              <div className="absolute -inset-8 bg-gradient-to-tr from-amber-500/25 via-gold/15 to-sky-500/15 blur-3xl rounded-[3rem] pointer-events-none opacity-80" />
              <div className="relative aspect-[4/5] sm:aspect-square rounded-[2rem] p-2 bg-white/[0.04] border border-white/15 shadow-2xl shadow-black/50 backdrop-blur-xs">
                <div className="relative w-full h-full rounded-[1.6rem] overflow-hidden">
                  <ShowroomHotspots />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Trust strip */}
        <div className="relative z-10 border-t border-white/[0.08] bg-white/[0.02] backdrop-blur-sm">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-2 lg:grid-cols-4">
            {trustPoints.map(({ icon: Icon, title, desc }, i) => (
              <div
                key={title}
                className={`flex items-center gap-3 sm:gap-4 py-5 pr-3 lg:pr-6 ${i % 2 === 1 ? "pl-4 lg:pl-8 border-l border-white/[0.08]" : ""} ${i === 2 ? "lg:pl-8 lg:border-l border-white/[0.08]" : ""} ${i >= 2 ? "border-t lg:border-t-0 border-white/[0.08]" : ""}`}
              >
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full border border-amber-300/25 bg-amber-300/[0.06] text-amber-200 flex items-center justify-center flex-shrink-0">
                  <Icon size={17} strokeWidth={1.75} />
                </div>
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-semibold text-white leading-snug">{title}</div>
                  <div className="text-[11px] sm:text-xs text-slate-400 mt-0.5 leading-snug">{desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ───────── Categories ───────── */}
      <section className="py-14 md:py-20 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col md:flex-row justify-between md:items-end gap-4 mb-8 md:mb-10 reveal">
            <div className="max-w-xl">
              <span className="eyebrow">Shop by category</span>
              <h2 className="text-3xl md:text-[2.75rem] md:leading-[1.08] font-semibold tracking-[-0.03em] text-ink mt-4">
                Everything your build needs,{" "}
                <span className="font-display italic text-gold-dark">under one roof.</span>
              </h2>
            </div>
            <Link href="/products" className="link-arrow w-fit py-1.5">
              View full catalogue <ArrowRight size={15} />
            </Link>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
            {staticCategories.map((cat, idx) => {
              const Icon = cat.icon;
              const count = categoryCounts[idx] || 0;
              return (
                <Link
                  key={cat.slug}
                  href={`/products?category=${cat.slug}`}
                  className="group card-lux relative overflow-hidden p-4 sm:p-7 flex flex-col justify-between min-h-[195px] sm:min-h-[260px] reveal"
                >
                  <div className={`absolute inset-x-0 top-0 h-28 sm:h-32 bg-gradient-to-b ${cat.tint} to-transparent opacity-70 group-hover:opacity-100 transition-opacity duration-500`} />
                  <div className="relative flex items-start justify-between gap-2">
                    <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-white border border-ink/10 shadow-sm text-ink flex items-center justify-center shrink-0 group-hover:bg-ink group-hover:text-gold-light transition-colors duration-500">
                      <Icon size={18} className="sm:w-5 sm:h-5" strokeWidth={1.75} />
                    </div>
                    <span className="text-[11px] sm:text-xs font-medium text-slate-500 text-right leading-tight">
                      {count} {count === 1 ? "online item" : "online items"}
                    </span>
                  </div>

                  <div className="relative mt-6 sm:mt-10">
                    <h3 className="text-base sm:text-xl font-semibold tracking-tight text-ink leading-snug">{cat.name}</h3>
                    <p className="text-xs sm:text-sm text-slate-500 mt-1 sm:mt-1.5 leading-relaxed line-clamp-2 sm:line-clamp-none">{cat.desc}</p>
                    <div className="mt-3 sm:mt-5 flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-ink">
                      Explore
                      <ArrowUpRight size={15} className="transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* ───────── Featured products ───────── */}
      <section className="pb-14 md:pb-20 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto w-full">
          <div className="flex flex-col md:flex-row justify-between md:items-end gap-4 mb-8 md:mb-10 reveal">
            <div className="max-w-xl">
              <span className="eyebrow">Featured</span>
              <h2 className="text-3xl md:text-[2.75rem] md:leading-[1.08] font-semibold tracking-[-0.03em] text-ink mt-4">
                Hand-picked for{" "}
                <span className="font-display italic text-gold-dark">your project.</span>
              </h2>
            </div>
            <Link href="/products" className="link-arrow w-fit">
              Explore all products <ArrowRight size={15} />
            </Link>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
            {featuredProducts.slice(0, 8).map((prod) => (
              <ProductCard key={prod.id} product={prod} className="reveal" />
            ))}
          </div>
        </div>
      </section>

      <WhyChooseGoodwill />

      <BrandShowcase />

      {/* ───────── Showroom ───────── */}
      <section className="relative isolate z-0 w-full overflow-hidden hero-backdrop noise text-white">
        <div className="absolute inset-0 hero-grid pointer-events-none opacity-60" />

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 md:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-stretch">
          <div className="lg:col-span-5 flex flex-col justify-center reveal">
            <span className="eyebrow eyebrow-light">Visit our showroom</span>
            <h2 className="text-3xl md:text-[2.75rem] font-semibold tracking-[-0.03em] mt-4 leading-[1.05]">
              See it, touch it,{" "}
              <span className="font-display italic text-gold-gradient">before you buy.</span>
            </h2>
            <p className="text-slate-400 mt-4 max-w-md leading-relaxed">
              Live displays of switches, lights, fittings and sanitaryware — with staff who help you pick the right part.
            </p>

            <ul className="mt-8 flex flex-col divide-y divide-white/[0.07] border-y border-white/[0.07]">
              <li>
                <a
                  href="https://maps.app.goo.gl/Zs6T2dt8EJwcDVHw9"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex items-center gap-4 py-4"
                >
                  <span className="w-10 h-10 rounded-full bg-white/[0.05] border border-white/10 flex items-center justify-center flex-shrink-0">
                    <MapPin size={17} className="text-gold-light" strokeWidth={1.75} />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm text-white font-medium">Opp. Kulappully Bus Stand</span>
                    <span className="block text-xs text-slate-500 mt-0.5">Palakkad–Ponnani Highway, Shoranur 679122</span>
                  </span>
                  <ArrowRight size={16} className="text-slate-600 group-hover:text-gold-light group-hover:translate-x-0.5 transition-all" />
                </a>
              </li>
              <li>
                <a href="tel:+919744164444" className="group flex items-center gap-4 py-4">
                  <span className="w-10 h-10 rounded-full bg-white/[0.05] border border-white/10 flex items-center justify-center flex-shrink-0">
                    <PhoneCall size={17} className="text-gold-light" strokeWidth={1.75} />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm text-white font-medium">97441 64444</span>
                    <span className="block text-xs text-slate-500 mt-0.5">Also 95445 54555 · 99618 98888</span>
                  </span>
                  <ArrowRight size={16} className="text-slate-600 group-hover:text-gold-light group-hover:translate-x-0.5 transition-all" />
                </a>
              </li>
              <li className="flex items-center gap-4 py-4">
                <span className="w-10 h-10 rounded-full bg-white/[0.05] border border-white/10 flex items-center justify-center flex-shrink-0">
                  <Clock size={17} className="text-gold-light" strokeWidth={1.75} />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm text-white font-medium">Mon – Sat · 8:00 AM – 8:00 PM</span>
                  <span className="block text-xs text-slate-500 mt-0.5">Sunday closed</span>
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium border ${
                    shopOpen ? "text-emerald-300 border-emerald-400/30 bg-emerald-400/10" : "text-slate-400 border-white/10 bg-white/[0.04]"
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${shopOpen ? "bg-emerald-400 animate-pulse" : "bg-slate-500"}`} />
                  {shopOpen ? "Open now" : "Closed now"}
                </span>
              </li>
            </ul>

            <div className="flex flex-wrap gap-3 mt-8">
              <a
                href="https://maps.app.goo.gl/Zs6T2dt8EJwcDVHw9"
                target="_blank"
                rel="noopener noreferrer"
                className="btn-gold"
              >
                <MapPin size={16} />
                Get directions
              </a>
              <a href="https://wa.me/919744164444" target="_blank" rel="noopener noreferrer" className="btn-outline-light">
                <MessageCircle size={16} />
                WhatsApp us
              </a>
            </div>
          </div>

          <div className="lg:col-span-7 relative reveal">
            <div className="absolute -inset-6 bg-gradient-to-tr from-amber-500/15 via-gold/10 to-sky-500/10 blur-3xl rounded-[3rem] pointer-events-none opacity-70" />
            <div className="relative flex flex-col h-full min-h-[380px] lg:min-h-[460px] rounded-[2rem] p-2.5 bg-white/[0.04] border border-white/15 shadow-2xl shadow-black/50 backdrop-blur-xs">
              <div className="relative isolate flex-1 w-full min-h-[300px] rounded-[1.45rem] overflow-hidden bg-ink-2 border border-white/10">
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center px-6 text-slate-400">
                  <MapPin size={24} className="text-gold-light" />
                  <p className="text-sm font-medium text-white">Goodwill Electrical World, Kulappully</p>
                </div>
                <iframe
                  title="Goodwill Electrical World location map"
                  src="https://maps.google.com/maps?q=Goodwill+kulappully&t=&z=16&ie=UTF8&iwloc=&output=embed"
                  className="w-full h-full border-0 absolute inset-0 z-10"
                  allowFullScreen
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                ></iframe>
              </div>

              <div className="flex items-center justify-between gap-3 px-3 pt-3 pb-1.5">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-gradient-to-b from-gold-light to-gold flex items-center justify-center flex-shrink-0 shadow-sm">
                    <Store size={16} className="text-ink" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">Goodwill Electrical World</div>
                    <div className="text-xs text-slate-400 truncate">Opp. Kulappully Bus Stand · Shoranur</div>
                  </div>
                </div>
                <a
                  href="https://maps.app.goo.gl/Zs6T2dt8EJwcDVHw9"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/[0.08] hover:bg-gold hover:text-ink border border-white/15 hover:border-gold text-xs font-semibold text-white transition-all whitespace-nowrap shrink-0"
                >
                  <span>Open Maps</span>
                  <ArrowUpRight size={14} />
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
