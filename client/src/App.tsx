import { Suspense, useEffect, useLayoutEffect } from "react";
import { Toaster } from "sonner";
import SocialProofNotifications from "./components/SocialProofNotifications";
import SocialProofNotificationsLP from "./components/SocialProofNotificationsLP";
import { useLocation } from "wouter";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Redirect, Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import { lazyWithStaleAssetRecovery as lazy } from "./lib/lazyWithStaleAssetRecovery";
import { DR_JUMANA_AL_DEEK_BLOG_URL } from "./lib/externalLinks";
import { refreshRedesignFlowTheme } from "./lib/redesignFlowTheme";

const HomeHrt3 = lazy(() => import("./pages/HomeHrt3"));

// Lazy load everything else
const NotFound = lazy(() => import("@/pages/NotFound"));
const StartWomen = lazy(() => import("@/pages/StartWomen"));
const DiscoveryCall = lazy(() => import("@/pages/DiscoveryCall"));
const ThankYou = lazy(() => import("@/pages/ThankYou"));
const LpHrt2 = lazy(() => import("@/pages/LpHrt2"));
const LpHrt3 = lazy(() => import("@/pages/LpHrt3"));
const BrandAmbassador = lazy(() => import("@/pages/BrandAmbassador"));
const LpGlp1 = lazy(() => import("@/pages/LpGlp1"));
const Locations = lazy(() => import("@/pages/Locations"));
const AdminSettings = lazy(() => import("@/pages/AdminSettings"));
const AdminLogin = lazy(() => import("@/pages/AdminLogin"));
const AdminNetvalvePayments = lazy(() => import("@/pages/AdminNetvalvePayments"));
const ThanksPayment = lazy(() => import("@/pages/ThanksPayment"));
const DrAldeekBooking = lazy(() => import("@/pages/DrAldeekBooking"));

// Legal pages
const PrivacyPolicy = lazy(() => import("@/pages/PrivacyPolicy"));
const TermsOfService = lazy(() => import("@/pages/TermsOfService"));
const HipaaNotice = lazy(() => import("@/pages/HipaaNotice"));
const ConsentTelehealth = lazy(() => import("@/pages/ConsentTelehealth"));
const SubscriptionPolicy = lazy(() => import("@/pages/SubscriptionPolicy"));
const ShippingPolicy = lazy(() => import("@/pages/ShippingPolicy"));
const TestPayment = lazy(() => import("@/pages/TestPayment"));
const LpWL2 = lazy(() => import("@/pages/LpWL2"));
const ThankYou2 = lazy(() => import("@/pages/ThankYou2"));
const ThankYouVideo = lazy(() => import("@/pages/ThankYouVideo"));
const ThankYouVideo4799 = lazy(() => import("@/pages/ThankYouVideo4799"));
const ThankYouVideo97 = lazy(() => import("@/pages/ThankYouVideo97"));
const ThanksPaymentWL2 = lazy(() => import("@/pages/ThanksPaymentWL2"));
const Accessibility = lazy(() => import("@/pages/Accessibility"));
const CareTeamBooking = lazy(() => import("@/pages/CareTeamBooking"));
const CareTeamBookingConfirmed = lazy(() => import("@/pages/CareTeamBookingConfirmed"));
const LiveWebinar = lazy(() => import("@/pages/LiveWebinar"));
const LiveWebinar2 = lazy(() => import("@/pages/LiveWebinar2"));
const LiveWebinar3 = lazy(() => import("@/pages/LiveWebinar3"));
const WebinarRegistrationConfirmed = lazy(() => import("@/pages/WebinarRegistrationConfirmed"));
const LiveWebinar3Confirmed = lazy(() => import("@/pages/LiveWebinar3Confirmed"));
const FreeMasterclass = lazy(() => import("@/pages/FreeMasterclass"));
const MasterclassVideoFirst = lazy(() => import("@/pages/MasterclassVideoFirst"));
const Masterclass2 = lazy(() => import("@/pages/Masterclass2"));
const Masterclass3 = lazy(() => import("@/pages/Masterclass3"));
const Masterclass4 = lazy(() => import("@/pages/Masterclass4"));
const Asynchronous = lazy(() => import("@/pages/Asynchronous"));
const WeightLossMenopause = lazy(() => import("@/pages/WeightLossMenopause"));
const WeightLossMenopauseV2 = lazy(() => import("@/pages/WeightLossMenopauseV2"));
// Location pages - Virginia
const LocationVirginia = lazy(() => import("@/pages/LocationVirginia"));
const LocationMcLean = lazy(() => import("@/pages/LocationMcLean"));
const LocationGreatFalls = lazy(() => import("@/pages/LocationGreatFalls"));
const LocationVienna = lazy(() => import("@/pages/LocationVienna"));
const LocationReston = lazy(() => import("@/pages/LocationReston"));
const LocationArlington = lazy(() => import("@/pages/LocationArlington"));
const LocationCulpeperVA = lazy(() => import("@/pages/LocationCulpeperVA"));
const LocationWarrentonVA = lazy(() => import("@/pages/LocationWarrentonVA"));
const LocationMiddleburgVA = lazy(() => import("@/pages/LocationMiddleburgVA"));
const LocationLeesburgVA = lazy(() => import("@/pages/LocationLeesburgVA"));
const LocationFredericksburgVA = lazy(() => import("@/pages/LocationFredericksburgVA"));
const LocationAlexandriaVA = lazy(() => import("@/pages/LocationAlexandriaVA"));
const LocationFallsChurchVA = lazy(() => import("@/pages/LocationFallsChurchVA"));
const LocationTysonsVA = lazy(() => import("@/pages/LocationTysonsVA"));
const LocationHerndonVA = lazy(() => import("@/pages/LocationHerndonVA"));

// Location pages - Maryland
const LocationMaryland = lazy(() => import("@/pages/LocationMaryland"));
const LocationBethesda = lazy(() => import("@/pages/LocationBethesda"));
const LocationChevyChase = lazy(() => import("@/pages/LocationChevyChase"));
const LocationPotomac = lazy(() => import("@/pages/LocationPotomac"));
const LocationRockville = lazy(() => import("@/pages/LocationRockville"));
const LocationSilverSpring = lazy(() => import("@/pages/LocationSilverSpring"));
const LocationEastonMD = lazy(() => import("@/pages/LocationEastonMD"));
const LocationFrederickMD = lazy(() => import("@/pages/LocationFrederickMD"));
const LocationAnnapolisMD = lazy(() => import("@/pages/LocationAnnapolisMD"));
const LocationBelAirMD = lazy(() => import("@/pages/LocationBelAirMD"));
const LocationEllicottCityMD = lazy(() => import("@/pages/LocationEllicottCityMD"));
const LocationChevyChaseMD = lazy(() => import("@/pages/LocationChevyChaseMD"));

// Location pages - DC
const LocationDC = lazy(() => import("@/pages/LocationDC"));
const LocationGeorgetown = lazy(() => import("@/pages/LocationGeorgetown"));
const LocationCapitolHill = lazy(() => import("@/pages/LocationCapitolHill"));
const LocationDupontCircle = lazy(() => import("@/pages/LocationDupontCircle"));
const LocationChevyChaseDC = lazy(() => import("@/pages/LocationChevyChaseDC"));
const LocationFriendshipHeights = lazy(() => import("@/pages/LocationFriendshipHeights"));

// Location pages - Florida
const LocationFlorida = lazy(() => import("@/pages/LocationFlorida"));
const LocationMiami = lazy(() => import("@/pages/LocationMiami"));
const LocationBocaRaton = lazy(() => import("@/pages/LocationBocaRaton"));
const LocationNaples = lazy(() => import("@/pages/LocationNaples"));
const LocationSarasota = lazy(() => import("@/pages/LocationSarasota"));
const LocationTampa = lazy(() => import("@/pages/LocationTampa"));
const LocationMarcoIslandFL = lazy(() => import("@/pages/LocationMarcoIslandFL"));
const LocationVeroBeachFL = lazy(() => import("@/pages/LocationVeroBeachFL"));
const LocationJupiterFL = lazy(() => import("@/pages/LocationJupiterFL"));
const LocationPalmBeachGardensFL = lazy(() => import("@/pages/LocationPalmBeachGardensFL"));
const LocationPonteVedraFL = lazy(() => import("@/pages/LocationPonteVedraFL"));

// Location pages - North Carolina
const LocationNorthCarolina = lazy(() => import("@/pages/LocationNorthCarolina"));
const LocationCharlotteNC = lazy(() => import("@/pages/LocationCharlotteNC"));
const LocationRaleighNC = lazy(() => import("@/pages/LocationRaleighNC"));
const LocationCaryNC = lazy(() => import("@/pages/LocationCaryNC"));
const LocationChapelHillNC = lazy(() => import("@/pages/LocationChapelHillNC"));
const LocationWilmingtonNC = lazy(() => import("@/pages/LocationWilmingtonNC"));
const LocationAshevilleNC = lazy(() => import("@/pages/LocationAshevilleNC"));
const LocationPinehurstNC = lazy(() => import("@/pages/LocationPinehurstNC"));
const LocationSouthernPinesNC = lazy(() => import("@/pages/LocationSouthernPinesNC"));
const LocationMooresvilleNC = lazy(() => import("@/pages/LocationMooresvilleNC"));
const LocationWaxhawNC = lazy(() => import("@/pages/LocationWaxhawNC"));
const LocationApexNC = lazy(() => import("@/pages/LocationApexNC"));

// Location pages - Pennsylvania
const LocationPennsylvania = lazy(() => import("@/pages/LocationPennsylvania"));
const LocationPhiladelphiaPA = lazy(() => import("@/pages/LocationPhiladelphiaPA"));
const LocationPittsburghPA = lazy(() => import("@/pages/LocationPittsburghPA"));
const LocationWaynePA = lazy(() => import("@/pages/LocationWaynePA"));
const LocationDoylestownPA = lazy(() => import("@/pages/LocationDoylestownPA"));
const LocationNewtownSquarePA = lazy(() => import("@/pages/LocationNewtownSquarePA"));
const LocationMalvernPA = lazy(() => import("@/pages/LocationMalvernPA"));
const LocationKennettSquarePA = lazy(() => import("@/pages/LocationKennettSquarePA"));
const LocationWestChesterPA = lazy(() => import("@/pages/LocationWestChesterPA"));
const LocationNewtownPA = lazy(() => import("@/pages/LocationNewtownPA"));
const LocationHorshamPA = lazy(() => import("@/pages/LocationHorshamPA"));
const LocationLansdalePA = lazy(() => import("@/pages/LocationLansdalePA"));

// Location pages - Colorado
const LocationColorado = lazy(() => import("@/pages/LocationColorado"));
const LocationDenverCO = lazy(() => import("@/pages/LocationDenverCO"));
const LocationBoulderCO = lazy(() => import("@/pages/LocationBoulderCO"));
const LocationColoradoSpringsCO = lazy(() => import("@/pages/LocationColoradoSpringsCO"));
const LocationHighlandsRanchCO = lazy(() => import("@/pages/LocationHighlandsRanchCO"));
const LocationFortCollinsCO = lazy(() => import("@/pages/LocationFortCollinsCO"));
const LocationGreenwoodVillageCO = lazy(() => import("@/pages/LocationGreenwoodVillageCO"));
const LocationCastleRockCO = lazy(() => import("@/pages/LocationCastleRockCO"));
const LocationParkerCO = lazy(() => import("@/pages/LocationParkerCO"));
const LocationLongmontCO = lazy(() => import("@/pages/LocationLongmontCO"));
const LocationLovelandCO = lazy(() => import("@/pages/LocationLovelandCO"));
const LocationSteamboatSpringsCO = lazy(() => import("@/pages/LocationSteamboatSpringsCO"));

// Location pages - Arizona
const LocationArizona = lazy(() => import("@/pages/LocationArizona"));
const LocationScottsdaleAZ = lazy(() => import("@/pages/LocationScottsdaleAZ"));
const LocationParadiseValleyAZ = lazy(() => import("@/pages/LocationParadiseValleyAZ"));
const LocationChandlerAZ = lazy(() => import("@/pages/LocationChandlerAZ"));
const LocationGilbertAZ = lazy(() => import("@/pages/LocationGilbertAZ"));
const LocationTempeAZ = lazy(() => import("@/pages/LocationTempeAZ"));
const LocationTucsonAZ = lazy(() => import("@/pages/LocationTucsonAZ"));
const LocationPeoriaAZ = lazy(() => import("@/pages/LocationPeoriaAZ"));
const LocationQueenCreekAZ = lazy(() => import("@/pages/LocationQueenCreekAZ"));
const LocationSurpriseAZ = lazy(() => import("@/pages/LocationSurpriseAZ"));
const LocationFountainHillsAZ = lazy(() => import("@/pages/LocationFountainHillsAZ"));
const LocationPrescottAZ = lazy(() => import("@/pages/LocationPrescottAZ"));

// Location pages - Texas
const LocationTexas = lazy(() => import("@/pages/LocationTexas"));
const LocationHoustonTX = lazy(() => import("@/pages/LocationHoustonTX"));
const LocationAustinTX = lazy(() => import("@/pages/LocationAustinTX"));
const LocationDallasTX = lazy(() => import("@/pages/LocationDallasTX"));
const LocationSanAntonioTX = lazy(() => import("@/pages/LocationSanAntonioTX"));
const LocationTheWoodlandsTX = lazy(() => import("@/pages/LocationTheWoodlandsTX"));
const LocationPlanoTX = lazy(() => import("@/pages/LocationPlanoTX"));
const LocationMcKinneyTX = lazy(() => import("@/pages/LocationMcKinneyTX"));
const LocationSugarLandTX = lazy(() => import("@/pages/LocationSugarLandTX"));
const LocationFriscoTX = lazy(() => import("@/pages/LocationFriscoTX"));
const LocationRoundRockTX = lazy(() => import("@/pages/LocationRoundRockTX"));

// Location pages - Georgia, Illinois, and Michigan statewide hubs
const LocationGeorgia = lazy(() => import("@/pages/LocationGeorgia"));
const LocationIllinois = lazy(() => import("@/pages/LocationIllinois"));
const LocationMichigan = lazy(() => import("@/pages/LocationMichigan"));

// Article imports — each file self-registers into articleComponents on load
import "./articles/why-weight-gain-feels-different-in-menopause";
import "./articles/what-is-food-noise-midlife";
import "./articles/putting-yourself-last-has-to-change";

// Loading fallback
function PageLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="animate-pulse flex flex-col items-center gap-3">
        <div className="w-10 h-10 rounded-full border-3 border-pink-500 border-t-transparent animate-spin" />
        <span className="text-sm text-gray-500">Loading...</span>
      </div>
    </div>
  );
}

/** Keeps saved links to MedMethod's former on-site blog useful after the move. */
function ExternalBlogRedirect() {
  useEffect(() => {
    window.location.replace(DR_JUMANA_AL_DEEK_BLOG_URL);
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center px-6 text-center">
      <p className="text-sm text-[#514a52]" role="status">
        Opening Dr. Al-Deek&apos;s blog…
      </p>
    </div>
  );
}

/** Expose the supplied standalone store in the route list without rebuilding it. */
function SupplementsStandaloneRedirect() {
  useEffect(() => {
    window.location.replace("/supplements");
  }, []);

  return <a href="/supplements">Opening supplements…</a>;
}

/** Expose the supplied standalone intake prototypes in the route list without rebuilding them. */
function WeightLossIntakeStandaloneRedirect() {
  useEffect(() => {
    window.location.replace("/weight-loss-intake");
  }, []);

  return <a href="/weight-loss-intake">Opening weight-loss intake…</a>;
}

function IntakeStandaloneRedirect() {
  useEffect(() => {
    window.location.replace("/intake/");
  }, []);

  return <a href="/intake/">Opening intake…</a>;
}

function IntakeThankYouStandaloneRedirect() {
  useEffect(() => {
    window.location.replace("/intake/thank-you/");
  }, []);

  return <a href="/intake/thank-you/">Opening intake confirmation…</a>;
}

/** Open the original quiz document without mounting it inside the site theme. */
function HormoneSymptomQuizStandaloneRedirect() {
  useEffect(() => {
    window.location.replace("/hormone-symptom-quiz");
  }, []);

  return <a href="/hormone-symptom-quiz">Opening Hormone Symptom Quiz…</a>;
}

/** Load the supplied Feeling Stuck document without shared styling or overlays. */
function FeelingStuckQuizStandaloneRedirect() {
  useEffect(() => {
    window.location.replace("/feeling-stuck");
  }, []);

  return <a href="/feeling-stuck">Opening Feeling Stuck Quiz…</a>;
}

/** Load the original Tirzepatide prototype as a standalone document. */
function TirzepatideLandingStandaloneRedirect() {
  useEffect(() => {
    window.location.replace("/Tirzepatide-LP");
  }, []);

  return <a href="/Tirzepatide-LP">Opening Tirzepatide landing page…</a>;
}

/** Keep the new webinar's copied layout isolated from the global React theme. */
function MenopauseWebinarStandaloneRedirect() {
  useEffect(() => {
    window.location.replace(window.location.pathname + window.location.search + window.location.hash);
  }, []);

  return <a href="/menopause-webinar">Opening MedMethod Direct webinar…</a>;
}

function Router() {
  // make sure to consider if you need authentication for certain routes
  return (
    <Suspense fallback={<PageLoader />}>
      <Switch>
        <Route path={"/"} component={HomeHrt3} />
        <Route path={"/blog"} component={ExternalBlogRedirect} />
        <Route path={"/blog/:slug"} component={ExternalBlogRedirect} />
        <Route path={"/virginia"} component={LocationVirginia} />
        <Route path="/virginia/mclean" component={LocationMcLean} />
        <Route path="/virginia/great-falls" component={LocationGreatFalls} />
        <Route path="/virginia/vienna" component={LocationVienna} />
        <Route path="/virginia/reston" component={LocationReston} />
        <Route path="/virginia/arlington" component={LocationArlington} />
        <Route path="/virginia/culpeper" component={LocationCulpeperVA} />
        <Route path="/virginia/warrenton" component={LocationWarrentonVA} />
        <Route path="/virginia/middleburg" component={LocationMiddleburgVA} />
        <Route path="/virginia/leesburg" component={LocationLeesburgVA} />
        <Route path="/virginia/fredericksburg" component={LocationFredericksburgVA} />
        <Route path="/virginia/alexandria" component={LocationAlexandriaVA} />
        <Route path="/virginia/falls-church" component={LocationFallsChurchVA} />
        <Route path="/virginia/tysons" component={LocationTysonsVA} />
        <Route path="/virginia/herndon" component={LocationHerndonVA} />
        <Route path="/maryland" component={LocationMaryland} />
        <Route path="/maryland/bethesda" component={LocationBethesda} />
        <Route path="/maryland/chevy-chase" component={LocationChevyChase} />
        <Route path="/maryland/potomac" component={LocationPotomac} />
        <Route path="/maryland/rockville" component={LocationRockville} />
        <Route path="/maryland/silver-spring" component={LocationSilverSpring} />
        <Route path="/maryland/easton" component={LocationEastonMD} />
        <Route path="/maryland/frederick" component={LocationFrederickMD} />
        <Route path="/maryland/annapolis" component={LocationAnnapolisMD} />
        <Route path="/maryland/bel-air" component={LocationBelAirMD} />
        <Route path="/maryland/ellicott-city" component={LocationEllicottCityMD} />
        <Route path="/maryland/chevy-chase-md" component={LocationChevyChaseMD} />
        <Route path="/washington-dc" component={LocationDC} />
        <Route path="/washington-dc/georgetown" component={LocationGeorgetown} />
        <Route path="/washington-dc/capitol-hill" component={LocationCapitolHill} />
        <Route path="/washington-dc/dupont-circle" component={LocationDupontCircle} />
        <Route path="/washington-dc/chevy-chase-dc" component={LocationChevyChaseDC} />
        <Route path="/washington-dc/friendship-heights" component={LocationFriendshipHeights} />
        <Route path="/florida" component={LocationFlorida} />
        <Route path="/florida/miami" component={LocationMiami} />
        <Route path="/florida/boca-raton" component={LocationBocaRaton} />
        <Route path="/florida/naples" component={LocationNaples} />
        <Route path="/florida/sarasota" component={LocationSarasota} />
        <Route path="/florida/tampa" component={LocationTampa} />
        <Route path="/florida/marco-island" component={LocationMarcoIslandFL} />
        <Route path="/florida/vero-beach" component={LocationVeroBeachFL} />
        <Route path="/florida/jupiter" component={LocationJupiterFL} />
        <Route path="/florida/palm-beach-gardens" component={LocationPalmBeachGardensFL} />
        <Route path="/florida/ponte-vedra" component={LocationPonteVedraFL} />
        <Route path="/north-carolina" component={LocationNorthCarolina} />
        <Route path="/north-carolina/charlotte" component={LocationCharlotteNC} />
        <Route path="/north-carolina/raleigh" component={LocationRaleighNC} />
        <Route path="/north-carolina/cary" component={LocationCaryNC} />
        <Route path="/north-carolina/chapel-hill" component={LocationChapelHillNC} />
        <Route path="/north-carolina/wilmington" component={LocationWilmingtonNC} />
        <Route path="/north-carolina/asheville" component={LocationAshevilleNC} />
        <Route path="/north-carolina/pinehurst" component={LocationPinehurstNC} />
        <Route path="/north-carolina/southern-pines" component={LocationSouthernPinesNC} />
        <Route path="/north-carolina/mooresville" component={LocationMooresvilleNC} />
        <Route path="/north-carolina/waxhaw" component={LocationWaxhawNC} />
        <Route path="/north-carolina/apex" component={LocationApexNC} />
        <Route path="/pennsylvania" component={LocationPennsylvania} />
        <Route path="/pennsylvania/philadelphia" component={LocationPhiladelphiaPA} />
        <Route path="/pennsylvania/pittsburgh" component={LocationPittsburghPA} />
        <Route path="/pennsylvania/wayne" component={LocationWaynePA} />
        <Route path="/pennsylvania/doylestown" component={LocationDoylestownPA} />
        <Route path="/pennsylvania/newtown-square" component={LocationNewtownSquarePA} />
        <Route path="/pennsylvania/malvern" component={LocationMalvernPA} />
        <Route path="/pennsylvania/kennett-square" component={LocationKennettSquarePA} />
        <Route path="/pennsylvania/west-chester" component={LocationWestChesterPA} />
        <Route path="/pennsylvania/newtown" component={LocationNewtownPA} />
        <Route path="/pennsylvania/horsham" component={LocationHorshamPA} />
        <Route path="/pennsylvania/lansdale" component={LocationLansdalePA} />
        <Route path="/colorado" component={LocationColorado} />
        <Route path="/colorado/denver" component={LocationDenverCO} />
        <Route path="/colorado/boulder" component={LocationBoulderCO} />
        <Route path="/colorado/colorado-springs" component={LocationColoradoSpringsCO} />
        <Route path="/colorado/highlands-ranch" component={LocationHighlandsRanchCO} />
        <Route path="/colorado/fort-collins" component={LocationFortCollinsCO} />
        <Route path="/colorado/greenwood-village" component={LocationGreenwoodVillageCO} />
        <Route path="/colorado/castle-rock" component={LocationCastleRockCO} />
        <Route path="/colorado/parker" component={LocationParkerCO} />
        <Route path="/colorado/longmont" component={LocationLongmontCO} />
        <Route path="/colorado/loveland" component={LocationLovelandCO} />
        <Route path="/colorado/steamboat-springs" component={LocationSteamboatSpringsCO} />
        <Route path="/arizona" component={LocationArizona} />
        <Route path="/arizona/scottsdale" component={LocationScottsdaleAZ} />
        <Route path="/arizona/paradise-valley" component={LocationParadiseValleyAZ} />
        <Route path="/arizona/chandler" component={LocationChandlerAZ} />
        <Route path="/arizona/gilbert" component={LocationGilbertAZ} />
        <Route path="/arizona/tempe" component={LocationTempeAZ} />
        <Route path="/arizona/tucson" component={LocationTucsonAZ} />
        <Route path="/arizona/peoria" component={LocationPeoriaAZ} />
        <Route path="/arizona/queen-creek" component={LocationQueenCreekAZ} />
        <Route path="/arizona/surprise" component={LocationSurpriseAZ} />
        <Route path="/arizona/fountain-hills" component={LocationFountainHillsAZ} />
        <Route path="/arizona/prescott" component={LocationPrescottAZ} />
        <Route path="/texas" component={LocationTexas} />
        <Route path="/texas/houston" component={LocationHoustonTX} />
        <Route path="/texas/austin" component={LocationAustinTX} />
        <Route path="/texas/dallas" component={LocationDallasTX} />
        <Route path="/texas/san-antonio" component={LocationSanAntonioTX} />
        <Route path="/texas/the-woodlands" component={LocationTheWoodlandsTX} />
        <Route path="/texas/plano" component={LocationPlanoTX} />
        <Route path="/texas/mckinney" component={LocationMcKinneyTX} />
        <Route path="/texas/sugar-land" component={LocationSugarLandTX} />
        <Route path="/texas/frisco" component={LocationFriscoTX} />
        <Route path="/texas/round-rock" component={LocationRoundRockTX} />
        <Route path="/georgia" component={LocationGeorgia} />
        <Route path="/illinois" component={LocationIllinois} />
        <Route path="/michigan" component={LocationMichigan} />
        <Route path="/lp/hrt2" component={LpHrt2} />
        <Route path="/lp/hrt3" component={LpHrt3} />
        <Route path="/lp/WL" component={LpGlp1} />
        <Route path="/brand-ambassador" component={BrandAmbassador} />
        <Route path="/dr-aldeek-booking" component={DrAldeekBooking} />
        <Route path="/discovery-call" component={DiscoveryCall} />
        <Route path="/thank-you" component={ThankYou} />
        <Route path="/locations" component={Locations} />
        <Route path="/start/women" component={StartWomen} />
        <Route path="/privacy-policy" component={PrivacyPolicy} />
        <Route path="/terms" component={TermsOfService} />
        <Route path="/hipaa-notice" component={HipaaNotice} />
        <Route path="/consent-to-telehealth" component={ConsentTelehealth} />
        <Route path="/subscription-policy" component={SubscriptionPolicy} />
        <Route path="/shipping-policy" component={ShippingPolicy} />
        <Route path="/accessibility" component={Accessibility} />
        <Route path="/privacy">{() => { window.location.href = "/privacy-policy"; return null; }}</Route>
        <Route path="/admin/login" component={AdminLogin} />
        <Route path="/admin/settings" component={AdminSettings} />
        <Route path="/admin/netvalve-payments" component={AdminNetvalvePayments} />
        <Route path="/admin"><Redirect to="/admin/settings" replace /></Route>
        <Route path="/admin/"><Redirect to="/admin/settings" replace /></Route>
        <Route path="/thanks-payment" component={ThanksPayment} />
        <Route path="/thanks-payment-wl2" component={ThanksPaymentWL2} />
        <Route path="/test-payment" component={TestPayment} />
        <Route path="/lp/WL2" component={LpWL2} />
        <Route path="/thank-you2" component={ThankYou2} />
        <Route path="/thank-you-video" component={ThankYouVideo} />
        <Route path="/thank-you-video/" component={ThankYouVideo} />
        <Route path="/thank-you-video-4799" component={ThankYouVideo4799} />
        <Route path="/thank-you-video-97" component={ThankYouVideo97} />
        <Route path="/care-team-booking" component={CareTeamBooking} />
        <Route path="/care-team-booking-confirmed" component={CareTeamBookingConfirmed} />
        <Route path="/live-webinar" component={LiveWebinar} />
        <Route path="/live-webinar2" component={LiveWebinar2} />
        <Route path="/live-webinar3" component={LiveWebinar3} />
        <Route path="/webinar-registration-confirmed" component={WebinarRegistrationConfirmed} />
        <Route path="/live-webinar3-confirmed" component={LiveWebinar3Confirmed} />
        <Route path="/free-masterclass" component={FreeMasterclass} />
        <Route path="/masterclass" component={Masterclass2} />
        <Route path="/masterclass2" component={MasterclassVideoFirst} />
        <Route path="/masterclass3" component={Masterclass3} />
        <Route path="/masterclass4" component={Masterclass4} />
        <Route path="/asynchronous" component={Asynchronous} />
        <Route path="/supplements" component={SupplementsStandaloneRedirect} />
        <Route path="/weight-loss-intake" component={WeightLossIntakeStandaloneRedirect} />
        <Route path="/hormone-symptom-quiz" component={HormoneSymptomQuizStandaloneRedirect} />
        <Route path="/feeling-stuck" component={FeelingStuckQuizStandaloneRedirect} />
        <Route path="/feeling-stuck/" component={FeelingStuckQuizStandaloneRedirect} />
        <Route path="/Tirzepatide-LP" component={TirzepatideLandingStandaloneRedirect} />
        <Route path="/menopause-webinar" component={MenopauseWebinarStandaloneRedirect} />
        <Route path="/intake/thank-you" component={IntakeThankYouStandaloneRedirect} />
        <Route path="/intake/" component={IntakeStandaloneRedirect} />
        <Route path="/weight-loss-menopause" component={WeightLossMenopause} />
        <Route path="/weight-loss-menopauseV2" component={WeightLossMenopauseV2} />
        <Route path={"/404"} component={NotFound} />
        <Route component={NotFound} />
      </Switch>
    </Suspense>
  );
}

function SocialProofNotificationsRouter() {
  const [location] = useLocation();
  if (location === "/admin" || location.startsWith("/admin/")) return null;
  if (location === "/hormone-symptom-quiz" || location === "/hormone-symptom-quiz/") return null;
  if (location === "/feeling-stuck" || location === "/feeling-stuck/") return null;
  if (location.replace(/\/$/, "") === "/Tirzepatide-LP") return null;
  if (location === "/menopause-webinar" || location === "/menopause-webinar/") return null;
  if (location === "/weight-loss-menopauseV2" || location === "/weight-loss-menopauseV2/") return null;
  if (location === "/thank-you-video-4799" || location === "/thank-you-video-4799/") return null;
  if (location === "/thank-you-video-97" || location === "/thank-you-video-97/") return null;
  if (location === "/masterclass2") return null;
  if (location === "/masterclass3") return null;
  if (location === "/masterclass4") return null;
  if (location === "/live-webinar" || location === "/live-webinar2" || location === "/live-webinar3" || location === "/live-webinar3-confirmed" || location === "/masterclass") return null;
  if (location === "/asynchronous" || location === "/weight-loss-menopause" || location === "/weight-loss-intake" || location === "/intake/" || location === "/intake/thank-you") return null;
  const isLpPage = location === "/lp/WL" || location === "/lp/hrt3" || location === "/" || location === "/lp/WL2";
  if (isLpPage) return <SocialProofNotificationsLP />;
  return <SocialProofNotifications />;
}

function App() {
  const [themePath] = useLocation();
  useLayoutEffect(() => { refreshRedesignFlowTheme(); }, [themePath]);
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light">
        <TooltipProvider>
          <Toaster position="top-center" richColors />
          <SocialProofNotificationsRouter />
          <Router />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
