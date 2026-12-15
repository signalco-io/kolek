import {
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Blocks,
  Boxes,
  ChevronDown,
  GitBranch,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { technologies } from "../lib/catalog";
import { exampleQuestions, repo } from "../lib/public-site";
import { sample } from "../lib/sample";
import { CardCover } from "./card-cover";
import { Emblem } from "./identity";
import { Tags } from "./technology";

const projects = sample.projects.filter((project) =>
  ["forest", "coast", "orbit"].includes(project.id),
);

export function LandingExamples() {
  return (
    <>
      <section
        id="examples"
        tabIndex={-1}
        className="landing-examples"
        aria-labelledby="example-heading"
      >
        <h2 id="example-heading">Explore a sample workspace</h2>
        <p>Open a project to see its apps and the technologies each one uses.</p>
        <div className="example-projects">
          {projects.map((project) => (
            <details className="card" key={project.id}>
              <summary>
                <span className="cover">
                  <CardCover cover={project.cover} />
                </span>
                <span className="card-body">
                  <Emblem cover={project.cover} />
                  <strong>{project.name}</strong>
                  <small>{project.description}</small>
                  <Tags tags={technologies(project)} />
                  <span className="card-foot spread">
                    <span>
                      <Boxes aria-hidden="true" /> {project.apps.length} apps
                    </span>
                    <ChevronDown aria-hidden="true" />
                  </span>
                </span>
              </summary>
              <dl>
                {project.apps.map((app) => (
                  <div key={app.id}>
                    <dt>{app.name}</dt>
                    <dd>
                      {app.stack.map((item) => `${item.name} ${item.version}`.trim()).join(" · ")}
                    </dd>
                  </div>
                ))}
              </dl>
            </details>
          ))}
        </div>
      </section>
      <section className="landing-features" aria-label="Using Kolek">
        <div>
          <h2>
            <GitBranch aria-hidden="true" /> Trace a package
          </h2>
          <p>
            Canopy’s Garden requests <code>field-maps</code> at <code>^2.4</code>. The lockfile pins{" "}
            <code>2.4.0</code>. Follow the package back to its manifest and the revision your agent
            checked.
          </p>
        </div>
        <div>
          <h2>
            <Blocks aria-hidden="true" /> Document a service
          </h2>
          <p>
            Garden uses Field Maps for map tiles. Its service entry explains how to request viewer
            access from a maintainer. Keep credentials in your secret store.
          </p>
        </div>
        <div>
          <h2>
            <Sparkles aria-hidden="true" /> Review suggestions
          </h2>
          <p>
            A React 19 rule suggests reviewing form actions in Garden and Dashboard. Ignore it for
            one app or ask an agent to record a fix and how it was verified.
          </p>
        </div>
      </section>
      <section className="landing-agent" aria-labelledby="agent-heading">
        <div>
          <h2 id="agent-heading">Ask your agent</h2>
          <p>
            Connect through the Model Context Protocol (MCP) to search across projects and read
            saved decisions. Start with read-only access. Enable edits when you want your agent to
            save a scan.
          </p>
          <div className="landing-links">
            <a href="/developers/#examples">
              Example queries <ArrowRight aria-hidden="true" />
            </a>
            <a href="/developers/#skills">Agent skills</a>
          </div>
        </div>
        <div className="example-questions">
          {exampleQuestions.map(({ question, answer }, index) => (
            <details key={question} open={index === 0}>
              <summary className="spread">
                {question} <ChevronDown aria-hidden="true" />
              </summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
      </section>
      <section className="landing-end spread">
        <div>
          <h2>Start with one project</h2>
          <p>
            Open your private workspace with a passkey. Add an app by hand or ask your agent to scan
            a repository. Your agent reads the code and saves its findings in Kolek.
          </p>
        </div>
        <div className="landing-links">
          <Link
            prefetch={false}
            className="button primary"
            href="#access"
            onNavigate={() => document.getElementById("access")?.focus({ preventScroll: true })}
          >
            Workspace access <ArrowUp aria-hidden="true" />
          </Link>
          <a href={`${repo}/blob/main/docs/hosting.md`}>
            Self-host Kolek <ArrowUpRight aria-hidden="true" />
          </a>
        </div>
      </section>
    </>
  );
}
