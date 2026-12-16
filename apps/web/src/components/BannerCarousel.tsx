import { useEffect, useState } from "react";
import type { IconName } from "./Icon";
import type { CSSProperties } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Link } from "react-router-dom";
import { useI18n } from "../lib/i18n";

interface Slide {
  id: string;
  kicker: string;
  title: string;
  text: string;
  cta: string;
  to: string;
  secondary: string;
  secondaryTo: string;
  calloutTitle: string;
  callout: string;
  stat: string;
  statLabel: string;
  colors: string[];
  icon: IconName;
  photos: Array<{ src: string; chip: string; alt: string }>;
}

const SLIDES: Slide[] = [
  {
    id: "street-price",
    kicker: "hero.slide1.kicker",
    title: "hero.slide1.title",
    text: "hero.slide1.text",
    cta: "hero.slide1.cta",
    to: "/bids/new",
    secondary: "hero.slide1.secondary",
    secondaryTo: "#nearby",
    calloutTitle: "hero.slide1.calloutTitle",
    callout: "hero.slide1.callout",
    stat: "hero.stat.response",
    statLabel: "hero.slide1.statLabel",
    colors: ["#c90b50", "#5a0b4e"],
    icon: "bids",
    photos: [
      { src: "/products/tomato-nattu.jpg", chip: "Nattu tomato · fresh today", alt: "Fresh nattu tomatoes" },
      { src: "/products/amul-taaza-toned-milk.jpg", chip: "Amul Taaza ₹26", alt: "Amul Taaza toned milk" },
    ],
  },
  {
    id: "breakfast",
    kicker: "hero.slide2.kicker",
    title: "hero.slide2.title",
    text: "hero.slide2.text",
    cta: "hero.slide2.cta",
    to: "#breakfast",
    secondary: "hero.slide2.secondary",
    secondaryTo: "/bids/new",
    calloutTitle: "hero.slide2.calloutTitle",
    callout: "hero.slide2.callout",
    stat: "₹64",
    statLabel: "hero.slide2.statLabel",
    colors: ["#9a4b08", "#5c2a06"],
    icon: "sparkles",
    photos: [
      { src: "/products/amul-taaza-toned-milk.jpg", chip: "Amul Taaza ₹26", alt: "Amul Taaza toned milk" },
      { src: "/products/farm-eggs.jpg", chip: "6 farm eggs ₹38", alt: "Farm eggs" },
    ],
  },
  {
    id: "delivery",
    kicker: "hero.slide3.kicker",
    title: "hero.slide3.title",
    text: "hero.slide3.text",
    cta: "hero.slide3.cta",
    to: "/orders",
    secondary: "hero.slide3.secondary",
    secondaryTo: "#nearby",
    calloutTitle: "hero.slide3.calloutTitle",
    callout: "hero.slide3.callout",
    stat: "hero.stat.live",
    statLabel: "hero.slide3.statLabel",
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
  const { t } = useI18n();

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
      aria-label={t("hero.label")}
    >
      <div className="hero-noise" aria-hidden />
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={slide.id}
          className="hero-grid"
          initial={{ opacity: 0, x: 28 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -20 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="hero-copy">
            <span className="hero-kicker"><span className="live-dot" />{t(slide.kicker)}</span>
            <h1>{t(slide.title)}</h1>
            <p>{t(slide.text)}</p>
            <div className="hero-actions">
              <Link className="btn accent" to={slide.to}>{t(slide.cta)}<span aria-hidden>→</span></Link>
              <Link className="hero-secondary" to={slide.secondaryTo}>{t(slide.secondary)}</Link>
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
              <span className="hero-callout-label">{t("hero.whyNego")}</span>
              <h3>{t(slide.calloutTitle)}</h3>
              <p>{t(slide.callout)}</p>
              <div className="hero-stat">
                <strong>{slide.stat.startsWith("hero.") ? t(slide.stat) : slide.stat}</strong>
                <span>{t(slide.statLabel)}</span>
              </div>
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
      <div className="hero-footer">
        <div className="hero-dots" aria-label={t("hero.chooseBanner")}>
          {SLIDES.map((entry, i) => (
            <button
              key={entry.id}
              className={`hero-dot ${i === index ? "active" : ""}`}
              aria-label={t("hero.showBanner", { number: i + 1 })}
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
