import { Suspense } from "react";
import { Camera, Clapperboard, Globe, Layers, Sparkles } from "lucide-react";
import { FeatureCard } from "@/components/FeatureCard";
import { MockupTool } from "@/components/MockupTool";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";
import { PLANS, PLAN_ORDER } from "@/lib/plans";
import { AUTH_ENABLED } from "@/lib/features";

const features = [
  {
    icon: Clapperboard,
    title: "Walkthrough videos",
    description: "Smooth scrolling, a natural cursor, click-to-zoom and page transitions, rendered to 1080p MP4 and GIF.",
  },
  {
    icon: Globe,
    title: "Auto navigation",
    description: "MockupVid crawls your site and captures its key pages automatically, ready for a walkthrough.",
  },
  {
    icon: Layers,
    title: "Real mobile and desktop layouts",
    description: "Phone and tablet frames use a true mobile render; laptop and desktop use the full desktop layout.",
  },
  {
    icon: Camera,
    title: "High-resolution PNG export",
    description: "Export 2x PNG mockups with device frames in four colours, one at a time or as a ZIP.",
  },
];

const faqs = [
  {
    q: "What is a website mockup generator?",
    a: "It turns a live website into images of that site shown on real devices, such as an iPhone, iPad, laptop or desktop monitor, for launches, portfolios, pitch decks and app store listings.",
  },
  {
    q: "Is MockupVid free?",
    a: AUTH_ENABLED
      ? `Yes. The Free plan includes ${PLANS.free.monthlyCaptures} captures each month with PNG export. Paid plans add more captures and multi-page walkthroughs.`
      : "Yes. You can capture websites, generate device mockups and export PNGs for free, with no sign-up.",
  },
  {
    q: "How do I turn my website into a video?",
    a: "Paste your URL, pick a style (Aurora, Duo, Midnight or Clean) and an aspect ratio (16:9, 9:16 or 1:1), and click Create video. MockupVid visits your site in a real browser, scrolls and clicks through your main pages, and renders a 15–30 second 1080p MP4, a GIF and a poster image.",
  },
  {
    q: "Which devices are supported?",
    a: "Mobile, tablet, laptop and desktop frames, each in space gray, silver, gold and midnight colour themes.",
  },
  {
    q: "Do I need to install anything?",
    a: "No. Paste your website URL in the browser and MockupVid captures it in the cloud.",
  },
];

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "SoftwareApplication",
      name: SITE_NAME,
      url: SITE_URL,
      applicationCategory: "DesignApplication",
      operatingSystem: "Web",
      description: SITE_DESCRIPTION,
      offers: PLAN_ORDER.map((id) => ({
        "@type": "Offer",
        name: PLANS[id].name,
        price: String(PLANS[id].price),
        priceCurrency: "USD",
      })),
    },
    {
      "@type": "FAQPage",
      mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
  ],
};

export default function HomePage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <section className="text-center mb-12 animate-fade-in">
        <div className="inline-flex items-center gap-2 glass px-4 py-2 rounded-full mb-6">
          <Sparkles className="w-4 h-4 text-primary" aria-hidden />
          <span className="text-sm text-muted-foreground">Website to video, in about a minute</span>
        </div>
        <h1 className="text-4xl md:text-6xl font-bold mb-4 tracking-tight">
          Turn Your Website Into
          <br />
          <span className="gradient-text">Stunning Walkthrough Videos</span>
        </h1>
        <p className="text-lg text-muted-foreground max-w-2xl mx-auto mb-8">
          Paste a URL. MockupVid tours your site like a real visitor, scrolling, clicking and zooming, and renders a
          1080p video in your choice of style, plus PNG mockups for every device.
        </p>
      </section>

      <Suspense fallback={<div className="h-24" />}>
        <MockupTool />
      </Suspense>

      <section className="mt-20" aria-labelledby="how-it-works">
        <div className="text-center mb-12">
          <h2 id="how-it-works" className="text-2xl font-semibold mb-2">How it works</h2>
          <p className="text-muted-foreground">From URL to launch-ready video in one step</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {features.map((feature) => (
            <FeatureCard key={feature.title} {...feature} />
          ))}
        </div>
      </section>

      <section className="mt-20 max-w-3xl mx-auto" aria-labelledby="faq">
        <h2 id="faq" className="text-2xl font-semibold mb-6 text-center">Frequently asked questions</h2>
        <div className="space-y-3">
          {faqs.map((f) => (
            <details key={f.q} className="glass rounded-xl p-4 group">
              <summary className="cursor-pointer font-medium list-none flex justify-between">
                {f.q}
                <span className="text-primary group-open:rotate-45 transition-transform" aria-hidden>+</span>
              </summary>
              <p className="mt-3 text-sm text-muted-foreground leading-relaxed">{f.a}</p>
            </details>
          ))}
        </div>
      </section>
    </>
  );
}
