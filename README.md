# Express ➕ Ory–Kratos   Auth   Proof  Of  Concept

## Overview

This proof of concept demonstrates browser-based authentication using Ory Kratos integrated with an Express.JS application.
The implementation showcases Kratos's self-service browser-based login flow, where users authenticate through a stateful flow mechanism that generates session cookies for subsequent requests.

The codebase supports two deployment modes: a local self-hosted Docker Compose stack running both Kratos and the Express app, or a cloud-hosted configuration using the Ory tunnel to proxy requests between a local Express server and an Ory Network project.

### Prerequisites

This README assumes you are already familiar with the componentry.

* [What is Express.JS?](https://www.w3schools.com/nodejs/nodejs_express.asp)

* [What is Ory and &quot;Ory–Kratos&quot;?](https://github.com/ory/kratos?tab=readme-ov-file#what-is-ory-kratos)

### Dependencies

- Node.js 20+
- Docker and Docker Compose (for self-hosted), OR;
- An Ory Network account and project (for cloud-hosted)

## Quick Start

This POC can be run either using a local `docker-compose` stack with _both_ the Ory Kratos image and the Express app, or with the Express app running locally alongside the Ory tunnel pointing to an Ory network cloud hosted Kratos project.

### Local `selfhosted` experience

**To run the selfhosted experience:**

```terminal
npm run start:selfhosted
```

(by default this will use an ephemeral SQLite database which will have one basic user added at startup).

### Cloud `ory-hosted` experience

**To run the cloud experience:**

```terminal
ORY_PROJECT_ID="<YOUR_ORY_PROJECT_ID>" npm run start:ory-hosted
```

(you will need your `ORY_PROJECT_ID`, and will be prompted by the Ory tunnel to login to your project).

---

Then navigate to [http://localhost:3000/](http://localhost:3000/) and you will be prompted to login.

---

## High-level Architecture

There are three main actors in this POC flow:

* The Browser,
* The Express App,
* Ory Kratos (either local or cloud).

```ascii
┌─────────────┐         ┌──────────────┐
│   Browser   │◄───────►│  Express App │
└─────-───────┘         │  (port 3000) │
      |                 └──────┬───────┘
      |                        │
      |                 ┌──────▼───────┐
      +────────────────►│  Ory Kratos  │
                        │ (port 4000)  │
                        └──────────────┘
```

---

## About the Ory `tunnel`

The Ory CLI tunnel solves two critical challenges when integrating a browser-based application with Ory Kratos:

### 1. Cookie Domain Requirements

Ory Kratos sets an `httponly` session cookie (`ory_kratos_session`) that must be sent with subsequent authenticated requests. For browsers to include this cookie automatically:

- **The cookie must be set from the same origin** as your application
- Cookies don't cross origins (e.g., a cookie from `kratos.example.com` won't be sent to `app.example.com`)

**Without the tunnel:** Your app at `localhost:3000` and Kratos at `cloud.ory.sh` are different origins, so the session cookie won't work.

**With the tunnel:** Both your app and Kratos appear to be on `localhost:3000`, making them the same origin. The tunnel proxies requests to Kratos while maintaining the cookie domain.

### 2. CORS Restrictions

JavaScript running in your application needs to make `fetch` requests to Kratos endpoints (e.g., to get flow data). These are cross-origin requests that require CORS headers.

**Without the tunnel:** You'd need to configure Kratos with CORS headers allowing your app's origin, which can be complex in production and poses security considerations.

**With the tunnel:** All requests appear same-origin, so **no CORS headers are needed**. The browser doesn't block the requests because it sees them as going to the same host.

---

## Ory Kratos Browser Based Login Flow

[This login flow is one that _creates a stateful flow_ within Ory first](https://www.ory.com/docs/kratos/self-service/flows/user-login), then using data (such as the FlowID and [CSRF token](https://en.wikipedia.org/wiki/Cross-site_request_forgery#Cookie-to-header_token)) from that flow, performs a login using user-supplied credentials.
Ory–Kratos then supplies a session ID (in the form of the `ory_kratos_session` Cookie) which can be used to authenticate further requests.

### Browser Login Flow Sequence Diagram

```mermaid
sequenceDiagram
    participant Browser
    participant App as Express App
    participant Kratos as Ory Kratos

    Browser->>App: GET / (no Cookie set)
    App->>App: Read the Cookie header to determine session status
    App->>Browser: 302 Redirect to <KRATOS-HOST>/self-service/login/browser
    Browser->>Kratos: GET /self-service/login/browser 🏳
    Kratos-->>Kratos: Create login flow
    Kratos-->>Kratos: Generate flowID
    Kratos->>Browser: 302 Redirect to <EXPRESS APP>/login.html?flow=<flowID> (with flowID in query params)
    Browser->>App: GET /login.html?flow=<flowID>
    App-->>Browser: HTML Login page with JavaScript fetch to /self-service/login/flows?id=<flowID>
    Browser->>Kratos: (fetch) GET /self-service/login/flows?id=<flowID> 🔴
    Kratos-->>Browser: JSON payload containing login flow data (UI nodes, CSRF token)
    Browser->>Browser: User enters credentials
    Browser->>Kratos: POST /self-service/login?flow=<flowID> 🏳<br/>(credentials + CSRF token)
    Kratos-->>Kratos: Validate credentials
    Kratos-->>Kratos: Create session
    Kratos->>Browser: 302 Redirect to login success URL (/) with session Cookie (ory_kratos_session) set 🚩
    Browser->>App: GET / (with session Cookie set) 🏳 🚩🛡
    App->>App: Read the Cookie header to determine session status
    App->>Kratos: GET /sessions/whoami (with cookie)
    Kratos-->>App: Return session data (user identity) JSON
    App-->>Browser: Render authenticated page
```

### Key Components

- **flowID**: Unique identifier for each login attempt, preventing [CSRF attacks](https://developer.mozilla.org/en-US/docs/Web/Security/Attacks/CSRF).
- **Session Cookie**: `ory_kratos_session` Cookie‡ set by Kratos after successful authentication.
- **CSRF Token**: Embedded in the login form to prevent cross-site request forgery.

### Notes

- 🏳: No [cross origin resource sharing (CORS)](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS) checks need to take place on top-level (window) navigation actions from the browser, such as full page redirects or (non-script) form submissions.
- 🔴: `fetch`/ XHR requests **from JavaScript** running on the loaded app page _are cross origin_ when making requests to Ory Kratos.
- 🛡: As the Cookie set by Ory is [`httponly`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie#httponly), this step **must** use a top-level browser navigation action (in this instance, a form submission).
- 🚩: As this `ory_kratos_session` Cookie‡ is _set by the Kratos host_, the app and Kratos **must be on the same origin**.  Achieving this is the main purpose of [the Ory tunnel](https://www.ory.com/docs/guides/cli/proxy-and-tunnel) ([as it allows them to share a top-level domain](https://www.ory.com/docs/kratos/self-service/flows/user-login#initialize-login-flow)).

‡ Note: [the name of the Cookie set by Ory–Kratos _is_ configurable](https://www.ory.com/docs/kratos/guides/configuring-cookies), but defaults to `ory_kratos_session`.
