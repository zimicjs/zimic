import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import Layout from '@theme/Layout';
import TabItem from '@theme/TabItem';
import Tabs from '@theme/Tabs';

import ZimicLogo from '@@/public/images/logo.svg';

import Button from '@/components/common/Button';
import CogIcon from '@/components/icons/CogIcon';
import GlobeIcon from '@/components/icons/GlobeIcon';
import HeartIcon from '@/components/icons/HeartIcon';
import HighVoltageIcon from '@/components/icons/HighVoltageIcon';
import OpenPackageIcon from '@/components/icons/OpenPackageIcon';

import FeatureCard from './components/FeatureCard';
import GetStartedLink from './components/GetStartedLink';
import GradientBackground from './components/GradientBackground';
import HomeSection from './components/HomeSection';
import PackagePanel from './components/PackagePanel';
import { packages } from './components/packages';
import SponsorsImage from './components/SponsorsImage';

const GITHUB_SPONSORS_URL = 'https://github.com/sponsors/zimicjs';

function HomePage() {
  const { siteConfig } = useDocusaurusContext();

  return (
    <Layout description={siteConfig.tagline} wrapperClassName="overflow-x-hidden">
      <GradientBackground />

      <main className="min-h-96 w-full space-y-16 pt-24">
        <div className="flex flex-col items-center space-y-8 px-12">
          <div className="relative">
            <div
              className="bg-highlight-500/30 absolute -inset-4 -z-1 h-[calc(100%+2rem)] w-[calc(100%+2rem)] rounded-full"
              style={{ filter: 'blur(4rem)' }}
            />

            <ZimicLogo role="img" title={siteConfig.title} className="h-40 w-40" />
          </div>

          <div className="flex flex-col items-center space-y-6 text-center">
            <h1 className="from-highlight-600 via-highlight-400 to-highlight-300 dark:from-highlight-500 dark:via-highlight-300 dark:to-highlight-300 w-fit bg-gradient-to-br bg-clip-text text-7xl text-transparent">
              {siteConfig.title}
            </h1>

            <span className="text-2xl font-medium">{siteConfig.tagline}</span>

            <p className="mb-0 max-w-2xl text-lg text-slate-700 dark:text-slate-200">
              Declare your API once in a TypeScript schema. Your requests, responses, messages, and interceptors all use
              its types, so a change to the schema fails the build wherever the code no longer matches.
            </p>
          </div>

          <GetStartedLink arrow />
        </div>

        <HomeSection
          title="A typed toolkit for HTTP and WebSockets"
          titleId="packages"
          description="Schemas, clients, servers, and interceptors that share the same types. Start with one package and add more as your project grows."
          className="mx-auto max-w-6xl pb-0"
        >
          <Tabs className="justify-center">
            {packages.map((packageInfo) => (
              <TabItem key={packageInfo.id} value={packageInfo.id} label={packageInfo.name}>
                <div className="pt-8">
                  <PackagePanel package={packageInfo} />
                </div>
              </TabItem>
            ))}
          </Tabs>
        </HomeSection>

        <HomeSection
          title="Why Zimic"
          titleId="highlights"
          description="Describe your HTTP and WebSocket APIs once and keep using the fetch and WebSocket you already know. TypeScript checks every request and message."
          className="mx-auto max-w-[96rem]"
        >
          <div className="grid grid-cols-[repeat(auto-fit,minmax(15rem,1fr))] gap-6">
            <FeatureCard
              title="TypeScript-first"
              description="Catch a wrong path, a missing parameter, or an unexpected body in your editor, before it reaches production. Autocomplete fills in the rest."
              icon={<HighVoltageIcon aria-hidden="true" />}
            />
            <FeatureCard
              title="HTTP and WebSocket"
              description="One approach for both protocols. Declare a schema, then use the same kind of typed client and interceptor for requests and messages, so learning one teaches you the other."
              icon={<CogIcon aria-hidden="true" />}
            />
            <FeatureCard
              title="Native APIs"
              description="Built on fetch, Request, Response, Headers, and WebSocket, and kept close to them. What you know carries over, and Zimic adds types and conveniences on top."
              icon={<OpenPackageIcon aria-hidden="true" />}
            />
            <FeatureCard
              title="Always in sync"
              description="Clients, servers, and tests share one schema. Change it once, and TypeScript shows what to update."
              icon={<GlobeIcon aria-hidden="true" />}
            />
          </div>
        </HomeSection>

        <HomeSection
          title="Type your first request in minutes"
          titleId="get-started"
          description="Declare a schema and let TypeScript check the rest."
          className="border-primary-500/10 dark:border-primary-500/20 bg-primary-500/5 dark:bg-primary-500/15 mx-auto w-screen overflow-hidden border-t"
        >
          <GetStartedLink arrow className="mx-auto -mt-6" />
        </HomeSection>

        <HomeSection
          title="Sponsors"
          titleId="sponsors"
          description="Zimic is open source and free to use. If you find it useful, consider becoming a sponsor!"
          className="mx-auto -mt-16 max-w-[96rem] space-y-12"
        >
          <Button
            as="link"
            href={GITHUB_SPONSORS_URL}
            leftIcon={<HeartIcon aria-hidden="true" />}
            className="mx-auto -mt-6 no-underline"
          >
            Sponsor Zimic
          </Button>

          <SponsorsImage />
        </HomeSection>
      </main>
    </Layout>
  );
}

export default HomePage;
