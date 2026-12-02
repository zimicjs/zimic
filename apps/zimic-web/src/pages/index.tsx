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
          </div>

          <GetStartedLink arrow />
        </div>

        <HomeSection
          title="Your API, end to end"
          titleId="packages"
          description="Declare each HTTP or WebSocket API in a schema, then use it to type clients, WebSocket servers, and interceptors. Pick the packages your project needs."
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
          description="Describe your API once, keep the web platform you know, and let TypeScript check the rest."
          className="mx-auto max-w-[96rem]"
        >
          <div className="grid grid-cols-[repeat(auto-fit,minmax(15rem,1fr))] gap-6">
            <FeatureCard
              title="Type-safe by design"
              description="Types come from your schema, not from casts or guesses. Mistakes show up in your editor, and autocomplete fills in the rest."
              icon={<HighVoltageIcon aria-hidden="true" />}
            />
            <FeatureCard
              title="HTTP and WebSocket"
              description="Requests and messages follow the same model. Declare a schema, then type clients, WebSocket servers, and interceptors with it."
              icon={<CogIcon aria-hidden="true" />}
            />
            <FeatureCard
              title="Native APIs"
              description="Where a web API exists, Zimic follows it. Names and behavior stay the same, so what you know carries over."
              icon={<OpenPackageIcon aria-hidden="true" />}
            />
            <FeatureCard
              title="Always in sync"
              description="Your schema is the single source of truth. Change it once, and TypeScript shows every place to update."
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
