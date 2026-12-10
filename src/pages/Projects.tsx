import React, { useState } from "react";
import { motion } from "framer-motion";
import { Code, Globe, Github, Gamepad2, Calendar, Sparkles, Star, Heart } from "lucide-react";
import { Project } from "../types";
import { pageTransition } from "../utils/animation";
import Stonemoth from "../assets/projects/Stonemoth.jpg";
import Flawp from "../assets/projects/Flawp.jpg";
import WaywardWarlock from "../assets/projects/WaywardWarlock.jpg";
import SpotifyCustomizer from "../assets/projects/SpotifyCustomizer.jpg";
import Portfolio from "../assets/projects/Portfolio.jpg";
import NetWorthLedger from "../assets/projects/NetWorthLedger.jpg";

const formatDescription = (text: string) => {
  return text.replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>");
};

const projects: Project[] = [
  {
    title: "Nearly Zero",
    description:
      "My online shop for clothing made of natural fibers. Every piece is tagged by how much plastic it contains, " +
      "from **0%** to under 5%, and you can filter by that level.",
    tags: ["JavaScript", "Vercel Functions", "Supabase", "E-commerce"],
    type: "web",
    date: "2026-09-20",
    links: { demo: "https://www.wearnearlyzero.com" },
  },
  {
    title: "BrinaMaps",
    description:
      "A map and directions app built on open map data, with no ads or sponsored results. Turn-by-turn voice " +
      "directions, opening hours, offline areas, and a meet-in-the-middle feature for picking a fair place to meet. " +
      "On the web and as an iPhone app.",
    tags: ["JavaScript", "MapLibre", "OpenStreetMap", "iOS"],
    type: "apps",
    date: "2026-10-16",
    links: { demo: "https://brinamaps.com" },
  },
  {
    title: "SMP Photography",
    description:
      "Booking pages for my photography in Baja: beach, family and dog portrait sessions at La Salina, and " +
      "Airbnb, VRBO and real estate listing photos for the Rosarito to Ensenada area.",
    tags: ["HTML", "CSS", "Booking"],
    type: "web",
    date: "2026-10-28",
    links: {
      demo: "/portraits",
      extra: { label: "Listing Photos", url: "/listings" },
    },
  },
  {
    title: "Music Analyst",
    description:
      "Load a Spotify data export and see your listening history, top artists and playlists outside the app. " +
      "Exports everything as CSV so you can keep it or move it to another service. Runs entirely in the browser.",
    tags: ["JavaScript", "Charts", "Data Export"],
    type: "tools",
    date: "2026-10-29",
    links: { demo: "/musicanalyst" },
  },
  {
    title: "Workout",
    description:
      "A dumbbell-and-mat training plan built from goals, body stats and schedule, based on NSCA and ACSM guidelines. " +
      "It guides each session with warm-ups, rest timers and targeted stretches, then adjusts exercise difficulty and weight from what you log.",
    tags: ["JavaScript", "Fitness", "Local storage"],
    type: "tools",
    date: "2026-11-02",
    links: { demo: "/workout" },
  },
  {
    title: "Net Worth Ledger",
    description:
      "Import CSV exports from any bank and see net worth over time. Matches each bank's columns, removes " +
      "duplicates across overlapping exports, and never sends files anywhere: everything stays in the browser.",
    tags: ["JavaScript", "Data Cleaning", "Charts"],
    type: "tools",
    image: NetWorthLedger,
    date: "2026-10-11",
    links: { demo: "/networth" },
  },
  {
    title: "The Curated Estates",
    description:
      "Website for a full-service estate sale company: services, how the process works, and consultation requests.",
    tags: ["Next.js", "v0", "Vercel"],
    type: "web",
    date: "2026-01-15",
    links: { demo: "https://www.thecuratedestates.com" },
  },
  {
    title: "Personal Portfolio",
    description:
      "This site: a playful, animated home for my work, photography and tools. It also hosts the Net Worth Ledger, " +
      "Workout, Music Analyst and photography booking pages.",
    tags: ["React", "Tailwind CSS", "Vite", "Vercel", "TypeScript"],
    type: "web",
    image: Portfolio,
    date: "2024-10-15",
    links: {
      demo: "https://sabrinapalmer.com",
      github: "https://github.com/sabrinapalmer/portfolio",
    },
  },
  {
    title: "Factor Trail",
    description:
      "A strategy number puzzle I made about **division**: plan trails where each number divides the one before it " +
      "(48 → 24 → 8 → 4). Trails are only checked when you let go, steady ratios and prime finishes earn bonuses, " +
      "and you can see what falls in next.",
    tags: ["JavaScript", "CSS Animation", "Browser Game"],
    type: "games",
    date: "2026-11-30",
    links: { demo: "/factortrail" },
  },
  {
    title: "Stonemoth",
    description:
      'Created for Ludum Dare Game Jam 56 with the theme "Tiny Creatures". Working alongside ' +
      '<a href="https://bradjste.com" target="_blank" rel="noopener noreferrer" class="text-purple-500 hover:text-purple-700">Brad Stevenson</a>, ' +
      "we built this game in just 72 hours. Out of nearly 2000 submissions, we achieved notable rankings: **94th** in Innovation and " +
      "**168th** in Theme.",
    tags: ["Unity", "C#", "Game Jam"],
    type: "games",
    image: Stonemoth,
    date: "2024-10-07",
    links: {
      demo: "https://bradjste.itch.io/stonemoth",
      github: "https://github.com/sabrinapalmer/STONEMOTH",
      extra: {
        label: "Game Jam Page",
        url: "https://ldjam.com/events/ludum-dare/56/ld56-game",
      },
    },
  },
  {
    title: "Spotify Playlist Customizer",
    description:
      "A web application that enhances the Spotify playlist experience by allowing users to create custom playlist " +
      "covers that reflect the songs in their playlist. Users can also reorganize their playlists based on various song features, " +
      "providing a new way to experience their music collections. Currently in development mode - email me to request access and try it out!",
    tags: ["React", "Node.js", "Spotify API"],
    type: "tools",
    image: SpotifyCustomizer,
    date: "2024-10-01",
    links: {
      demo: "https://playlistcustomizer.sabrinapalmer.com/",
    },
  },
  {
    title: "Flawp",
    description:
      'Developed for the Game Maker\'s Toolkit Game Jam 2022 with the theme "Roll of the Dice". ' +
      'Created in collaboration with <a href="https://bradjste.com" target="_blank" rel="noopener noreferrer" class="text-purple-500 hover:text-purple-700">Brad Stevenson</a>. ' +
      "Out of over 6000 entries, we achieved rankings of **792nd** in Creativity, **1251st** in Presentation, and **1042nd** Overall.",
    tags: ["Unity", "C#", "Game Jam"],
    type: "games",
    image: Flawp,
    date: "2022-07-17",
    links: {
      demo: "https://bradjste.itch.io/flawp",
      extra: {
        label: "Game Jam Page",
        url: "https://itch.io/jam/gmtk-jam-2022/rate/1625103",
      },
    },
  },
  {
    title: "Wayward Warlock",
    description:
      'Created for Ludum Dare Game Jam 49 with the theme "Unstable". ' +
      "As part of a team of four talented developers, we crafted this game competing against almost 3000 submissions. " +
      "While we faced strong competition, we gained valuable experience working as a larger team in the game jam environment.",
    tags: ["Unity", "C#", "Game Jam"],
    type: "games",
    image: WaywardWarlock,
    date: "2021-10-04",
    links: {
      github: "https://github.com/sabrinapalmer/WaywardWarlock",
      extra: {
        label: "Game Jam Page",
        url: "https://ldjam.com/events/ludum-dare/49/wayward-warlock",
      },
    },
  },
];

const sections: { type: Project["type"]; label: string; blurb: string }[] = [
  { type: "web", label: "Websites", blurb: "Sites and shops I run or built" },
  { type: "apps", label: "Apps", blurb: "Things you can install and use daily" },
  { type: "tools", label: "Tools", blurb: "Free tools for money, music and fitness" },
  { type: "games", label: "Games", blurb: "Play one here, plus my game jam entries" },
];

const filterLabels: Record<string, string> = {
  all: "All",
  ...Object.fromEntries(sections.map((s) => [s.type, s.label])),
};

const isExternal = (url?: string) => !!url && /^https?:/.test(url);
const linkProps = (url?: string) =>
  isExternal(url) ? { target: "_blank", rel: "noopener noreferrer" } : {};

const Projects: React.FC = () => {
  const [filter, setFilter] = useState<"all" | Project["type"]>("all");

  const byDate = (a: Project, b: Project) =>
    (b.date ? new Date(b.date).getTime() : 0) -
    (a.date ? new Date(a.date).getTime() : 0);

  const visibleSections = sections
    .filter((section) => filter === "all" || section.type === filter)
    .map((section) => ({
      ...section,
      items: projects.filter((p) => p.type === section.type).sort(byDate),
    }))
    .filter((section) => section.items.length > 0);

  return (
    <motion.div {...pageTransition}>
      <div className="space-y-8">
        <div>
          <h2 className="font-josefin text-3xl font-bold bg-gradient-to-r from-purple-500 to-pink-500 bg-clip-text text-transparent mb-8 inline-flex items-center backdrop-blur-xs">
            Projects & Tools
            <Gamepad2 className="text-pink-500 ml-2 mt-[-4px]" size={20} />
          </h2>

          <div className="flex flex-wrap gap-2">
            {["all", ...sections.map((s) => s.type)].map((type) => (
              <button
                key={type}
                onClick={() => setFilter(type as typeof filter)}
                className={`px-4 py-2 rounded-full transition-all duration-300 backdrop-blur-xs ${
                  filter === type
                    ? "font-josefin bg-gradient-to-r from-purple-400 to-pink-400 text-white shadow-md"
                    : "font-josefin bg-white/90 text-gray-600 hover:text-purple-500 hover:bg-purple-50"
                }`}
              >
                {filterLabels[type]}
              </button>
            ))}
          </div>
        </div>

        {visibleSections.map((section) => (
          <section key={section.type} className="space-y-4">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 backdrop-blur-xs">
              <h3 className="font-josefin text-2xl font-bold text-purple-500">
                {section.label}
              </h3>
              <p className="font-josefin text-sm text-gray-500">{section.blurb}</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              {section.items.map((project) => (
                <ProjectCard key={project.title} project={project} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </motion.div>
  );
};

const ProjectCard: React.FC<{ project: Project }> = ({ project }) => (
  <motion.div
    className="bg-white/90 rounded-xl shadow-md border border-purple-100 hover:shadow-lg transition-shadow backdrop-blur-xs"
    initial={{ opacity: 0, y: 20 }}
    animate={{ opacity: 1, y: 0 }}
  >
    {project.image ? (
      <img
        src={project.image}
        alt={project.title}
        className="w-full h-48 object-cover rounded-t-xl"
        loading="lazy"
        decoding="async"
      />
    ) : (
      <a
        href={project.links.demo}
        {...linkProps(project.links.demo)}
        className="relative flex h-48 items-center justify-center overflow-hidden rounded-t-xl bg-gradient-to-br from-purple-200 via-pink-100 to-purple-100"
        aria-label={project.title}
      >
        <Sparkles className="absolute left-6 top-6 text-purple-300" size={20} />
        <Star className="absolute right-8 bottom-8 text-pink-300" size={18} />
        <Heart className="absolute right-10 top-8 text-purple-200" size={16} />
        <span className="font-chango text-2xl text-center px-6 bg-gradient-to-r from-purple-500 to-pink-500 bg-clip-text text-transparent">
          {project.title}
        </span>
      </a>
    )}
    <div className="p-6">
      <div className="flex justify-between items-start mb-2">
        <a
          href={project.links.demo || project.links.extra?.url}
          {...linkProps(project.links.demo || project.links.extra?.url)}
          className="font-josefin text-xl font-semibold text-purple-500 hover:text-purple-700"
        >
          {project.title}
        </a>
        <div className="flex items-center text-gray-500 text-sm">
          <Calendar size={14} className="mr-1" />
          {new Date(project.date).toLocaleDateString("en-US", {
            month: "short",
            year: "numeric",
          })}
        </div>
      </div>
      <p
        className="font-josefin text-gray-600 mb-4"
        dangerouslySetInnerHTML={{
          __html: formatDescription(project.description),
        }}
      />
      <div className="flex flex-wrap gap-2 mb-4">
        {project.tags.map((tag) => (
          <span
            key={tag}
            className="font-josefin px-3 py-1 bg-purple-100 text-purple-500 rounded-full text-sm"
          >
            {tag}
          </span>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {project.links.demo && (
          <a
            href={project.links.demo}
            {...linkProps(project.links.demo)}
            className="font-josefin flex items-center gap-2 text-purple-500 hover:text-purple-700"
          >
            <Globe size={18} />
            <span>{isExternal(project.links.demo) ? "Live Demo" : "Open"}</span>
          </a>
        )}
        {project.links.github && (
          <a
            href={project.links.github}
            target="_blank"
            rel="noopener noreferrer"
            className="font-josefin flex items-center gap-2 text-purple-500 hover:text-purple-700"
          >
            <Github size={18} />
            <span>Source Code</span>
          </a>
        )}
        {project.links.extra && (
          <a
            href={project.links.extra.url}
            {...linkProps(project.links.extra.url)}
            className="font-josefin flex items-center gap-2 text-purple-500 hover:text-purple-700"
          >
            <Code size={18} />
            <span>{project.links.extra.label}</span>
          </a>
        )}
      </div>
    </div>
  </motion.div>
);

export default Projects;
