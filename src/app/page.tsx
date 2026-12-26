import { Suspense } from "react";
import { Camera, Clapperboard, Globe, Layers, Sparkles } from "lucide-react";
import { FeatureCard } from "@/components/FeatureCard";
import { MockupTool } from "@/components/MockupTool";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";
import { PLANS, PRICES, productName } from "@/lib/plans";
import { AUTH_ENABLED } from "@/lib/features";

const features = [
  {
    icon: Clapperboard,
    title: "Promo videos",
    description: "A voice-over that explains your business while your real website plays on screen, with music and captions.",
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
      ? `Yes. The Free plan includes ${PLANS.free.screenshots} website screenshots and one 15-second video each month, with a small MockupVid mark. Paid plans remove the mark, raise the limits and add longer videos.`
      : "Yes. You can capture websites, generate device mockups and export PNGs for free, with no sign-up.",
  },
  {
    q: "How do I turn my website into a video?",
    a: "Paste your URL and click Analyze my website. MockupVid reads your key pages and shows you a short summary of the business to check. Then choose Promo video and pick a style, length, voice and music. You can edit the script before the 1080p MP4 is made.",
  },
  {
    q: "How long should a promo video be?",
    a: "30 seconds suits most businesses: it's long enough to say what you do and why it matters, and short enough to watch to the end. Use 15 seconds for social ads and 60 seconds for a homepage explainer.",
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
      offers: [
        { name: PLANS.free.name, price: 0 },
        ...(["pack", "standard", "premium"] as const).map((id) => ({ name: productName(id), price: PRICES[id].monthly.USD })),
      ].map(({ name, price }) => ({ "@type": "Offer", name, price: String(price), priceCurrency: "USD" })),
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
          <span className="text-sm text-muted-foreground">Website to promo video, in a few minutes</span>
        </div>
        <h1 className="text-4xl md:text-6xl font-bold mb-4 tracking-tight">
          Turn Your Website Into
          <br />
          <span className="gradient-text">Stunning Promo Videos</span>
        </h1>
        <p className="text-lg text-muted-foreground max-w-2xl mx-auto mb-8">
          Paste a URL. MockupVid reads your site, learns what your business is about, and makes a narrated 1080p video
          that sells it, or PNG mockups for every device.
        </p>
      </section>

      <Suspense fallback={<div className="h-24" />}>
        <MockupTool />
      </Suspense>

      <section className="mt-20" aria-labelledby="how-it-works">
        <div className="text-center mb-12">
          <h2 id="how-it-works" className="text-2xl font-semibold mb-2">How it works</h2>
          <p className="text-muted-foreground">Analyze your site, choose video or screenshots, and download</p>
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
