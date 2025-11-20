#!/usr/bin/env bash
if [ "${ORY_PROJECT_ID}" == "" ]; then
  echo "ERROR: ORY_PROJECT_ID environment variable is not set."
  exit 1
fi
npm run build:ory-hosted

# Cleanup function to kill all child processes
cleanup() {
  kill $TUNNEL_PID 2>/dev/null
  kill $DOCKER_PID 2>/dev/null
  kill $(jobs -p) 2>/dev/null
  echo "auth server was shutdown gracefully"
  exit
}
trap cleanup EXIT INT TERM

npm run tunnel &
TUNNEL_PID=$!

sleep 1

docker run -p 3000:3000 --rm \
--name express-ory-auth-poc \
--env NODE_ENV=production \
--env ORY_WEB_BASE_URL=http://localhost:4000 \
--env ORY_PRIVATE_BASE_URL=http://host.docker.internal:4000/ \
--env ORY_MANAGEMENT_API_URL=http://host.docker.internal:4000/.ory/admin/ \
--env SKIP_USER_CREATION=true \
express-ory-auth-poc &
DOCKER_PID=$!

wait
