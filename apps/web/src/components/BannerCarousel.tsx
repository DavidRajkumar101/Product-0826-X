import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Link } from "react-router-dom";

const SLIDES = [
  {
    kicker: "Chennai · 1 km market",
    title: "Your street. Your price.",
    text: "Shop the shops around you, or tell them what you want to pay and let the neighbourhood compete for your basket.",
    cta: "🤝 Name your price",
    to: "/bids/new",
    calloutTitle: "How bidding works",
    callout: "Post your basket with a target price. Nearby shops accept or counter in two minutes. Pick the best total, then pay on delivery.",
  },
  {
    kicker: "Fresh from your local shops",
    title: "Real products. Real prices.",
    text: "Photos, MRP and discounts from the stores around you — compare the full landed total before you buy.",
    cta: "Browse shops",
    to: "#nearby",
    calloutTitle: "Compare the full total",
    callout: "Items, delivery, platform fee and tax are shown up front, so you never compare product price alone.",
  },
  {
    kicker: "Live delivery tracking",
    title: "Watch every order arrive.",
    text: "Follow the rider on OpenStreetMap with pickup and delivery codes, then see your payout and order timeline.",
    cta: "Track orders",
    to: "/orders",
    calloutTitle: "Pickup & delivery codes",
    callout: "Rotating codes keep the handoff secure while the rider moves from shop to your door.",
  },
];

export function BannerCarousel() {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % SLIDES.length), 4500);
    return () => window.clearInterval(timer);
  }, []);

  const slide = SLIDES[index]!;

  return (
    <section className="hero">
      <AnimatePresence mode="wait">
        <motion.div
          key={index}
          className="hero-grid"
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -24 }}
          transition={{ duration: 0.3 }}
        >
          <div>
            <span className="badge accent" style={{ marginBottom: 12 }}>
              {slide.kicker}
            </span>
            <h1>{slide.title}</h1>
            <p>{slide.text}</p>
            <div className="hero-actions">
              <Link className="btn accent" to={slide.to}>
                {slide.cta}
              </Link>
            </div>
          </div>
          <div className="hero-callout">
            <h3>{slide.calloutTitle}</h3>
            <p>{slide.callout}</p>
          </div>
        </motion.div>
      </AnimatePresence>
      <div className="hero-dots" aria-label="Choose banner">
        {SLIDES.map((entry, i) => (
          <button
            key={entry.title}
            className={`hero-dot ${i === index ? "active" : ""}`}
            aria-label={`Show banner ${i + 1}`}
            onClick={() => setIndex(i)}
          />
        ))}
      </div>
    </section>
  );
}
