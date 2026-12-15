import { useEffect, useState } from "react";
import type { IconName } from "./Icon";
import type { CSSProperties } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Link } from "react-router-dom";

const SLIDES: Array<{ kicker: string; title: string; text: string; cta: string; to: string; secondary: string; secondaryTo: string; calloutTitle: string; callout: string; stat: string; statLabel: string; colors: string[]; icon: IconName; photos: Array<{ src: string; chip: string; alt: string }> }> = [
  {
    kicker: "Chennai · your 1 km market",
    title: "Your street. Your price.",
    text: "Shop trusted neighbourhood stores, or name your price and watch local shops compete for your basket.",
    cta: "Name your price",
    to: "/bids/new",
    secondary: "Explore shops",
    secondaryTo: "#nearby",
    calloutTitle: "A better deal, together",
    callout: "Post your basket and target price. Nearby shops respond in about two minutes—you choose the best landed total.",
    stat: "2 min",
    statLabel: "typical response",
    colors: ["#c90b50", "#5a0b4e"],
    icon: "bids",
    photos: [
      { src: "/products/tomato-nattu.jpg", chip: "Nattu tomato · fresh today", alt: "Fresh nattu tomatoes" },
      { src: "/products/amul-taaza-toned-milk.jpg", chip: "Amul Taaza ₹26", alt: "Amul Taaza toned milk" },
    ],
  },
  {
    kicker: "Fresh picks · transparent prices",
    title: "Everyday essentials, elevated.",
    text: "Discover real products with clear prices, useful discounts and no surprises at checkout.",
    cta: "Shop fresh picks",
    to: "#fresh-picks",
    secondary: "Build a basket",
    secondaryTo: "/bids/new",
    calloutTitle: "The full total, up front",
    callout: "Compare items, delivery, platform fee and tax before you buy. The best price is the whole price.",
    stat: "100%",
    statLabel: "price transparency",
    colors: ["#9a4b08", "#5c2a06"],
    icon: "sparkles",
    photos: [
      { src: "/products/aashirvaad-whole-wheat-atta.jpg", chip: "Aashirvaad atta ₹247", alt: "Aashirvaad whole wheat atta" },
      { src: "/products/farm-eggs.jpg", chip: "Farm eggs · protein pick", alt: "Farm eggs" },
    ],
  },
  {
    kicker: "Live delivery · secure handoff",
    title: "From their shelf to your door.",
    text: "Follow every milestone and your rider live on the map, with secure pickup and delivery codes.",
    cta: "Track orders",
    to: "/orders",
    secondary: "Browse shops",
    secondaryTo: "#nearby",
    calloutTitle: "Always in the know",
    callout: "Real-time order updates, road distance and ETA keep you informed from acceptance to arrival.",
    stat: "Live",
    statLabel: "map & ETA",
    colors: ["#075e54", "#083b55"],
    icon: "scooter",
    photos: [
      { src: "/products/banana-robusta.jpg", chip: "Robusta · breakfast ready", alt: "Robusta bananas" },
      { src: "/products/tata-tea-gold.jpg", chip: "Tata Tea Gold · chai time", alt: "Tata Tea Gold" },
    ],
  },
];

export function BannerCarousel() {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % SLIDES.length), 6000);
    return () => window.clearInterval(timer);
  }, [paused, index]);

  const slide = SLIDES[index]!;
  const style = { "--hero-a": slide.colors[0], "--hero-b": slide.colors[1] } as CSSProperties;

  return (
    <section
      className="hero premium-hero"
      style={style}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      aria-roledescription="carousel"
      aria-label="nego highlights"
    >
      <div className="hero-noise" aria-hidden />
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={index}
          className="hero-grid"
          initial={{ opacity: 0, x: 28 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -20 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="hero-copy">
            <span className="hero-kicker"><span className="live-dot" />{slide.kicker}</span>
            <h1>{slide.title}</h1>
            <p>{slide.text}</p>
            <div className="hero-actions">
              <Link className="btn accent" to={slide.to}>{slide.cta}<span aria-hidden>→</span></Link>
              <Link className="hero-secondary" to={slide.secondaryTo}>{slide.secondary}</Link>
            </div>
          </div>
          <div className="hero-side">
            <div className="hero-collage" aria-hidden>
              {slide.photos.map((photo, photoIndex) => (
                <figure className={`hero-photo hero-photo-${photoIndex + 1}`} key={photo.src}>
                  <img src={photo.src} alt={photo.alt} loading="eager" />
                  <figcaption className="hero-photo-chip">{photo.chip}</figcaption>
                </figure>
              ))}
            </div>
            <div className="hero-callout">
              <span className="hero-callout-label">WHY NEGO</span>
              <h3>{slide.calloutTitle}</h3>
              <p>{slide.callout}</p>
              <div className="hero-stat">
                <strong>{slide.stat}</strong>
                <span>{slide.statLabel}</span>
              </div>
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
      <div className="hero-footer">
        <div className="hero-dots" aria-label="Choose banner">
          {SLIDES.map((entry, i) => (
            <button
              key={entry.title}
              className={`hero-dot ${i === index ? "active" : ""}`}
              aria-label={`Show banner ${i + 1}`}
              aria-current={i === index ? "true" : undefined}
              onClick={() => setIndex(i)}
            />
          ))}
        </div>
        <span className="hero-count">0{index + 1} / 0{SLIDES.length}</span>
      </div>
    </section>
  );
}
