// PoseTek support page. Public, no-login page: App Store Connect's Support URL
// points here, and App Review expects an easy way to contact us (guideline 1.5).
// Answers describe shipped behavior only; check the iOS app before adding one.
import { useEffect, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useThemeColor } from "../../lib/use-theme-color";
import {
  MINIMUM_IOS_VERSION,
  SUPPORT_EMAIL,
  SUPPORT_MAILTO,
  SUPPORT_QUESTIONS,
  type SupportQuestionId,
} from "./support-content";
import "./support.scss";
import ReportProblem from "./ReportProblem";
import AccountRecoveryRequest from "../../components/AccountRecoveryRequest";

function SupportEmail() {
  return <a href={SUPPORT_MAILTO}>{SUPPORT_EMAIL}</a>;
}

function Question({ id, children }: { id: SupportQuestionId; children: ReactNode }) {
  const question = SUPPORT_QUESTIONS.find(entry => entry.id === id)?.question;
  return (
    <div className="question" id={id}>
      <h3>{question}</h3>
      {children}
    </div>
  );
}

export default function SupportPage() {
  useThemeColor(null); // matches the privacy page: light browser chrome default
  useEffect(() => {
    document.title = "Support | PoseTek";
    // Deep links (/support#delete-account) land on their answer; the route is
    // lazy, so the browser's own hash scroll runs before the answer exists.
    const target = window.location.hash ? document.getElementById(decodeURIComponent(window.location.hash.slice(1))) : null;
    if (target) target.scrollIntoView();
    else window.scrollTo(0, 0);
  }, []);

  return (
    <div className="pt-support">
      <header>
        <Link to="/" className="logo">Pose<span>Tek</span></Link>
        <Link to="/" className="back-btn">← Home</Link>
      </header>

      <main>
        <div className="page-header">
          <div className="eyebrow">Support</div>
          <h1>PoseTek Support</h1>
          <p className="lead">Help with the PoseTek app and posetek.net. If your answer isn't below, email us and a person on our team will reply.</p>
        </div>

        <ReportProblem />
        <section id="contact" aria-labelledby="contact-heading">
          <h2 id="contact-heading">Contact us</h2>
          <p>Email is the fastest way to reach us, for anything from a sign-in problem to a question about your results.</p>
          <a className="contact-cta" href={SUPPORT_MAILTO}>Email {SUPPORT_EMAIL}</a>
          <p>So we can help on the first reply, please include:</p>
          <ul>
            <li>the email address on your PoseTek account;</li>
            <li>your device model and iOS version;</li>
            <li>what you were doing, what you expected, and what happened instead; and</li>
            <li>a screenshot or screen recording, if you have one.</li>
          </ul>
          <address className="contact-box">
            <strong>PoseTek Inc.</strong><br />
            3618 Cameron Avenue<br />
            Pleasanton, California<br />
            Email: <SupportEmail />
          </address>
        </section>

        <section id="questions" aria-labelledby="questions-heading">
          <h2 id="questions-heading">Common questions</h2>
          <nav className="question-list" aria-label="Common questions">
            <ul>
              {SUPPORT_QUESTIONS.map(entry => (
                <li key={entry.id}><a href={`#${entry.id}`}>{entry.question}</a></li>
              ))}
            </ul>
          </nav>

          <Question id="requirements">
            <p>An iPhone or iPad running iOS {MINIMUM_IOS_VERSION} or later, a PoseTek account, and camera access so you can record training videos. Coaches and players can also sign in at <Link to="/signin">posetek.net/signin</Link> from any modern browser.</p>
          </Question>

          <Question id="outdoor-sharing">
            <p>For workouts and drill results, open <Link to="/feed?panel=settings">Community sharing settings</Link> from athlete Home on the website. Choose whether to share workouts, select an audience, and save. Sharing saved rep videos with that audience is a separate choice. To share a recording, open Activity options on your workout, select Preview video for review, play the recording and select Submit video for review. A PoseTek moderator can watch the submitted clip. Your audience can see it only after approval. You can turn either sharing choice off in your settings.</p>
            <p>When your organization has outdoor sharing enabled, open your run, walk, hike or ride summary on the iPhone where you recorded it. Under Share this activity, choose your organization, team or friends in your organization. Choose Only me to withdraw an existing share. If you have changed organizations, use the option to remove it from your previous organization. An offline change takes effect when the server confirms it. If you no longer have the activity on that phone, contact <SupportEmail />.</p>
            <p>To stop automatic sharing on that iPhone, turn off Share future GPS activities with my organization. On the website, open Activity options on someone else's post and choose Report a problem. To report a comment, open the post’s comments and choose Report comment beside the comment. On your own post, choose Report a comment on this activity to open its comments. Describe the issue and select Send report. To block an athlete, open their options in People &amp; friends and select Block.</p>
          </Question>

          <Question id="create-account">
            <p>Create an account from the sign-in screen in the app or at <Link to="/signin">posetek.net/signin</Link>. If your club uses PoseTek, use the signup link or code your coach gave you, so your account connects to your spot on the team's roster. We send a verification email when you sign up; check your spam folder if it doesn't arrive.</p>
            <p>If your link or code doesn't work, ask your coach to send it again, or email us.</p>
            <p>For a player under 13, a parent or legal guardian should contact the club to arrange consent before setting up the player account. To create your own parent login on iPhone, select Parent on the Create Account screen and enter your parent code or link. This links your account to your child's existing profile.</p>
          </Question>

          <Question id="forgot-password">
            <p>On the website, open <Link to="/signin">sign in</Link> and choose <strong>Forgot password or need sign-in help?</strong>, then <strong>Reset password by email</strong>. In the app, choose <strong>Forgot password?</strong>. Enter your account email and check your inbox and spam folder.</p>
            <p>If email recovery does not help, request sign-in help below. PoseTek can help existing accounts after checking identity; organization admins can help players in their own organization. Your private link lets you choose your own password and keeps your existing results and access.</p>
            <AccountRecoveryRequest />
          </Question>

          <Question id="camera">
            <p>PoseTek needs camera access to record training videos. Open your device's Settings, find the app in the list, and turn on Camera. Then reopen the app. If recording still fails, restart your device and make sure it has free storage, then email us with your device model and iOS version.</p>
          </Question>

          <Question id="analysis">
            <p>Analysis works best when the player's whole body stays in the frame, the device is propped up or held steady, and the area is well lit. Record the attempt again if any of those were off.</p>
            <p>If a result still looks wrong, email us the date, the drill, and what looked wrong. We review individual results and can correct or remove them.</p>
          </Question>

          <Question id="ai-sharing">
            <p>In the iPhone app's player workspace, open Account menu (the initials button) → Account settings → AI sharing. Coaches and staff can open Account settings from the account icon on their home screen. AI coaching, workout generation and voice assistance stay off until you allow sharing. Review the information and providers shown: Google Vertex AI and Anthropic for coaching, TypeSafe (Jev) for voice requests, and OpenAI for live spoken responses. OpenAI receives the text to be spoken, which may include training information and coaching responses; bundled voice recordings do not send it your information. You can decline or revoke permission there; recording remains available. This choice is separate from microphone and speech-recognition permission. When on-device speech recognition is unavailable, the app asks before sending audio to Apple's speech service for voice and supported workout or capture controls. After allowing it, open Account settings → Stop sharing audio with Apple to withdraw that choice for your account on this device. Permission to send audio to Apple applies only to that account and installation. AI-sharing permission covers your own athlete profile only. AI for another athlete is temporarily unavailable to coaches, club administrators, PoseTek staff and linked parents or guardians. Account access or a guardian link does not authorize sharing that athlete's information with AI providers.</p>
            <p>On the athlete website, open Review AI sharing from Coach, Workouts or Account settings. The website checks the choice saved for the signed-in account. If you turned sharing off in this browser, allow sharing here to use AI again. An updated provider disclosure requires a new choice; an earlier allowance is not automatically carried forward.</p>
            <p>Revoking stops new AI requests. Requests already sent may finish, and existing conversations and reports are not deleted. If the app cannot confirm account-wide withdrawal, sharing stays off on that device; retry when connected. See <Link to="/privacy#ai-and-automated-processing">AI and automated processing</Link>.</p>
            <p>To flag an AI Coach reply on iPhone, choose Report response below the completed reply, describe the issue and send the report to PoseTek.</p>
          </Question>

          <Question id="diagnostic-media">
            <p>In Drill Settings, use Share diagnostic videos and images. It is off by default and available to eligible players for their own profile. Enabling it permits new failed recordings and calibration images from that account and athlete on that device to be sent to PoseTek support. It is separate from Save video to cloud.</p>
            <p>Turning it off stops new diagnostic media uploads, including queued media; an upload already started may finish. Diagnostic logs still send, and local recovery files may remain. Coaches cannot grant this permission for another athlete. See <Link to="/privacy#information-we-collect">information we collect</Link>.</p>
          </Question>

          <Question id="delete-account">
            <p>In the player workspace, open Account menu (the initials button) → Account settings → Delete account (coaches and staff: the account icon at the top of the home screen, then Account settings → Delete account). Confirm your identity and permanent deletion; no support email is required. This deletes the account, athlete profile, recordings and videos, workout logs, AI conversations and memories, your AI-sharing permission, and community feed posts and comments. A final cleanup pass starts about a day after you confirm. Our policy is to complete deletion within 30 days. De-identified statistics that can no longer be linked to you may remain. Check completion using the deletion receipt on the sign-in screen. Deletion is permanent. Removing a player from a team keeps their account and recordings; it is not account deletion. Deleting a coach’s account does not delete their players’ accounts or recordings. For help, or to ask us to delete specific videos or results without closing your account, email <SupportEmail />.</p>
            <p>To delete your own parent login, email <SupportEmail /> from the email address on your parent account. This deletes your parent login and links to your children. For each child with no login for whom you are the only linked parent, tell us whether to keep or delete their profile, recordings, results and training history. Keeping the profile leaves your family without direct access. Children with their own login or another linked parent keep their profiles. Do not email identity documents or your child’s training records.</p>
            <p>Our Privacy Policy explains <Link to="/privacy#your-choices-and-rights">your choices and rights</Link> and <Link to="/privacy#data-retention">how long deletion takes</Link>.</p>
          </Question>

          <Question id="parents">
            <p>For AI features, athletes under 13 and accounts marked as requiring parental permission need a verified parent or legal guardian's approval as well as their own AI-sharing choice. A valid birth date is required; you can enter a missing date in the app’s AI-sharing screen. Sign in to your linked parent account and open Account settings → Children's AI sharing → AI sharing for your child. Select Request parent verification, then contact <SupportEmail /> with the request reference so an authorized PoseTek reviewer can review your parent form. Do not email identity documents or your child’s training records. The reviewer checks your parental authority and matches eligible form evidence to your account and child; submitting a form or requesting a review does not enable AI. Once verified, return to the same screen, review the providers and information, and explicitly approve if you agree. Contact Support to correct an existing birth date. You can withdraw there at any time; if withdrawal cannot be confirmed, retry when connected or contact Support. A parent link or liability waiver alone does not establish verification.</p>
            <p>A parent or guardian can ask us at any time to review, correct, or delete their child's information, or to withdraw consent. To request deletion of the child's account, use Account menu (the initials button) → Account settings → Delete account from the child's own account when the child has a sign-in, or email us. To delete your own parent account, email us from the email address on that account. Deleting your parent account removes a child’s profile only if you are the only linked parent, the child has no login and you choose to delete that profile. Children with their own login or another linked parent keep their profiles. Email <SupportEmail />, or contact your child's club. See <Link to="/privacy#childrens-privacy">Children's privacy</Link> in our Privacy Policy.</p>
          </Question>

          <Question id="coaches-and-clubs">
            <p>Email us to set up your club or team, to get help with player signup links and rosters, or to change which staff can see your players. Tell us your club name and your role.</p>
          </Question>
        </section>

        <section id="policies" aria-labelledby="policies-heading">
          <h2 id="policies-heading">Policies</h2>
          <p>Our <Link to="/privacy">Privacy Policy</Link> explains what information PoseTek collects, how it is used and shared, and the choices you have.</p>
        </section>
      </main>

      <footer>
        <p>© 2026 PoseTek · <Link to="/">Home</Link> · <Link to="/support" onClick={() => window.scrollTo(0, 0)}>Support</Link> · <Link to="/privacy">Privacy Policy</Link></p>
      </footer>
    </div>
  );
}
