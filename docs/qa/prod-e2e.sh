#!/bin/bash
# Base URL of the site under test. Default is production; override with PROD_URL=https://your-host (or your own API address to test a local copy).
H=${PROD_URL:-https://35-244-47-229.sslip.io}; H=${H%/}; A=$H/api; TS=$(date +%s)
CE="qa.cand.$TS@example.com"; EE="qa.emp.$TS@example.com"; PW="QaTest#12345"
req(){ # name cookiejar method path [json]
  local n=$1 j=$2 m=$3 p=$4 d=$5
  out=$(curl -sk -m 40 -b $j -c $j -X $m "$A$p" -H "Content-Type: application/json" -H "Origin: $H" ${d:+-d "$d"} -w "\n%{http_code}")
  code=${out##*$'\n'}; body=${out%$'\n'*}
  printf "%-34s %s  %s\n" "$n" "$code" "$(echo "$body" | head -c 110 | tr '\n' ' ')"
  LAST="$body"
}
login(){ j=$1; em=$2
  csrf=$(curl -sk -c $j -b $j $A/auth/csrf | sed -E 's/.*"csrfToken":"([^"]+)".*/\1/')
  r=$(curl -sk -m 30 -c $j -b $j -X POST $A/auth/callback/credentials -H "Origin: $H" -H "Content-Type: application/x-www-form-urlencoded" --data-urlencode "csrfToken=$csrf" --data-urlencode "email=$em" --data-urlencode "password=$PW" --data-urlencode "json=true" -w " %{http_code}")
  echo "login $em -> $r" | head -c 200; echo
}
rm -f c.jar e.jar
echo "=== CANDIDATE ==="
req "cand signup" c.jar POST /auth/candidate/signup "{\"fullName\":\"QA Candidate\",\"email\":\"$CE\",\"password\":\"$PW\"}"
req "cand signup duplicate (expect 409)" c.jar POST /auth/candidate/signup "{\"fullName\":\"QA Candidate\",\"email\":\"$CE\",\"password\":\"$PW\"}"
req "cand signup short pw (expect 400)" c.jar POST /auth/candidate/signup "{\"fullName\":\"X\",\"email\":\"x$TS@example.com\",\"password\":\"abc\"}"
login c.jar $CE
req "users/me" c.jar GET /users/me
req "cand profile" c.jar GET /candidates/me
req "onboarding step1" c.jar PATCH /candidates/me/onboarding/step1 '{"firstName":"QA","lastName":"Candidate","phone":"+911234567890"}'
req "onboarding step2" c.jar PATCH /candidates/me/onboarding/step2 '{"githubUrl":"https://github.com/qa","linkedinUrl":"https://linkedin.com/in/qa"}'
printf 'QA Candidate\nSkills: React, Node\n' > r.pdf
out=$(curl -sk -m 40 -b c.jar -X POST $A/candidates/me/resume -H "Origin: $H" -F "resume=@r.pdf;type=application/pdf" -w "\n%{http_code}"); echo "resume upload (txt)                ${out##*$'\n'} $(echo "$out"|head -c 100|tr '\n' ' ')"
req "onboarding step3" c.jar PATCH /candidates/me/onboarding/step3 '{"primaryRole":"Frontend Developer","experienceLevel":"MID","skillTags":["React","TypeScript"]}'
req "onboarding step4" c.jar PATCH /candidates/me/onboarding/step4 '{"commitmentType":"FULL_TIME","minRate":30,"preferredRate":50,"timezone":"Asia/Kolkata"}'
req "start practice interview" c.jar POST /candidates/me/interviews/start '{"type":"AI_PRACTICE"}'
req "list jobs (public)" c.jar GET /jobs
JOB=$(echo "$LAST" | grep -o '"id":"[^"]*"' | head -1 | cut -d'"' -f4)
req "my applications" c.jar GET /candidates/me/applications
req "my AI interviews" c.jar GET /candidates/me/ai-interviews
req "my payroll" c.jar GET /candidates/me/payroll
req "payment methods" c.jar GET /candidates/me/payment-methods
req "RBAC: cand->employer API (expect 403)" c.jar GET /employers/me
req "RBAC: cand->admin API (expect 403)" c.jar GET /admin/users
echo "=== EMPLOYER ==="
req "emp signup" e.jar POST /auth/employer/signup "{\"fullName\":\"QA Employer\",\"email\":\"$EE\",\"password\":\"$PW\"}"
login e.jar $EE
req "emp profile" e.jar GET /employers/me
req "emp step1 company" e.jar PATCH /employers/me/onboarding/step1 '{"companyName":"QA Corp","website":"https://qa.example.com","industry":"Software"}'
req "emp step2 plan" e.jar PATCH /employers/me/onboarding/step2 "{\"plan\":\"PRO\",\"billingEmail\":\"$EE\"}"
req "post job" e.jar POST /employers/me/jobs '{"title":"QA React Dev","roleType":"Frontend","commitmentType":"FULL_TIME","rateFrom":40,"rateTo":60,"requiredSkills":["React"],"experienceLevel":"MID","description":"QA test job"}'
EJ=$(echo "$LAST" | grep -o '"id":"[^"]*"' | head -1 | cut -d'"' -f4)
[ -n "$EJ" ] && req "launch job" e.jar POST /employers/me/jobs/$EJ/launch
req "emp jobs" e.jar GET /employers/me/jobs
req "emp candidates" e.jar GET /employers/me/candidates
req "emp pipeline" e.jar GET /employers/me/pipeline
req "emp team" e.jar GET /employers/me/team
req "ai dashboard" e.jar GET /employers/me/ai/dashboard
req "ai templates" e.jar GET /employers/me/ai/templates
req "ai interviews list" e.jar GET /employers/me/ai/interviews
req "create AI interview" e.jar POST /employers/me/ai/interviews '{"title":"QA Interview","role":"Frontend Developer"}'
req "ai sessions" e.jar GET /employers/me/ai/sessions
req "ai candidates" e.jar GET /employers/me/ai/candidates
req "emp payroll" e.jar GET /employers/me/payroll
req "RBAC: emp->cand API (expect 403)" e.jar GET /candidates/me
req "RBAC: emp->admin API (expect 403)" e.jar GET /admin/users
echo "=== CROSS: candidate applies to employer's job ==="
req "public jobs" c.jar GET /jobs
J2=$(echo "$LAST" | grep -o '"id":"[^"]*"' | head -1 | cut -d'"' -f4)
[ -n "$J2" ] && req "apply to job" c.jar POST /applications "{\"jobId\":\"$J2\"}"
APP=$(echo "$LAST" | grep -o '"id":"[^"]*"' | head -1 | cut -d'"' -f4)
req "emp sees pipeline" e.jar GET /employers/me/pipeline
[ -n "$APP" ] && req "emp shortlists" e.jar PATCH /applications/$APP/status '{"status":"SHORTLISTED"}'
[ -n "$APP" ] && req "cand withdraw" c.jar PATCH /applications/$APP/withdraw
echo "=== PUBLIC/UNAUTH ==="
req "unauth /users/me (expect 401)" x.jar GET /users/me

echo "=== RECRUITMENT MODULE (job posting, applications, scorecards, analytics) ==="
req "public job board (expect 200)" x.jar GET "/recruitment/jobs?pageSize=2"
req "board: injection-style search (expect 200)" x.jar GET "/recruitment/jobs?search=%27%20OR%201%3D1%20--&workMode=BOGUS"
req "emp AI job content (source ai|template)" e.jar POST /recruitment/employer/jobs/generate-content '{"title":"Backend Engineer","category":"Software","skills":["Node.js","PostgreSQL"],"experienceLevel":"SENIOR"}'
echo "   source: $(echo "$LAST" | grep -o '"source":"[a-z]*"')   (must be \"ai\" on production; \"template\" means the Gemini key is missing)"
req "emp publishes job" e.jar POST /recruitment/employer/jobs "{\"title\":\"QA Smoke Job $TS\",\"description\":\"Smoke test job description that is long enough to publish.\",\"requiredSkills\":[\"Node.js\"],\"workMode\":\"REMOTE\",\"publish\":true}"
RJ=$(echo "$LAST" | grep -o '"id":"[^"]*"' | head -1 | cut -d'"' -f4)
[ -n "$RJ" ] && req "job visible on public board (expect 200)" x.jar GET /recruitment/jobs/$RJ
[ -n "$RJ" ] && { out=$(curl -sk -m 30 -X POST "$A/recruitment/jobs/$RJ/impression" -H "User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36" -H "Origin: $H"); echo "impression from a browser (expect counted:true) $(echo "$out" | head -c 80)"; }
out=$(curl -sk -m 30 -X POST "$A/recruitment/jobs/$RJ/impression" -H "User-Agent: Googlebot/2.1" -H "Origin: $H"); echo "impression from a bot (expect counted:false) $(echo "$out" | head -c 80)"
if [ -n "$RJ" ]; then
  printf '%%PDF-1.4 QA Candidate resume
' > r2.pdf
  out=$(curl -sk -m 40 -b c.jar -X POST "$A/recruitment/candidate/jobs/$RJ/apply" -H "Origin: $H" -F "fullName=QA Candidate" -F "email=$CE" -F "phone=+911234567890" -F "totalExperience=3" -F "skills=Node.js" -F "resume=@r2.pdf;type=application/pdf" -w "
%{http_code}")
  printf "%-34s %s  %s
" "cand applies (expect 201)" "${out##*$'
'}" "$(echo "$out" | head -c 90 | tr '
' ' ')"
  out=$(curl -sk -m 40 -b c.jar -X POST "$A/recruitment/candidate/jobs/$RJ/apply" -H "Origin: $H" -F "fullName=QA Candidate" -F "email=$CE" -F "phone=+911234567890" -F "totalExperience=3" -F "skills=Node.js" -F "resume=@r2.pdf;type=application/pdf" -w "
%{http_code}")
  printf "%-34s %s
" "cand applies again (expect 409)" "${out##*$'
'}"
  req "emp candidates of the job" e.jar GET "/recruitment/employer/jobs/$RJ/candidates"
  RA=$(echo "$LAST" | grep -o '"id":"[^"]*"' | head -1 | cut -d'"' -f4)
  req "emp analytics of the job" e.jar GET "/recruitment/employer/jobs/$RJ/analytics"
  [ -n "$RA" ] && req "emp shortlists via recruitment" e.jar PATCH /recruitment/employer/applications/$RA/decision '{"decision":"SHORTLISTED"}'
  req "cand my applications" c.jar GET /recruitment/candidate/applications
  req "cand notifications" c.jar GET /notifications
  req "emp notifications" e.jar GET /notifications
  req "RBAC: cand->employer recruitment (expect 403)" c.jar GET /recruitment/employer/jobs
  req "RBAC: emp->cand recruitment (expect 403)" e.jar GET /recruitment/candidate/applications
  req "emp closes job" e.jar PATCH /recruitment/employer/jobs/$RJ/status '{"status":"CLOSED"}'
  req "closed job hidden (expect 404)" x.jar GET /recruitment/jobs/$RJ
fi
req "unauth recruitment (expect 401)" x.jar GET /recruitment/employer/jobs
echo "=== URL MAPPING CHECKS ==="
for path in "/" "/jobs"; do printf "%-34s %s
" "site $path (expect 200)" "$(curl -sk -m 30 -o /dev/null -w '%{http_code}' "$H$path")"; done
printf "%-34s %s
" "http redirects to https (expect 301)" "$(curl -sk -m 30 -o /dev/null -w '%{http_code}' "http://${H#https://}/")"
echo "site bundle must not reference localhost:"; JS=$(curl -sk -m 30 "$H/" | grep -o 'assets/index-[^"]*\.js' | head -1); [ -n "$JS" ] && printf "  %s -> %s hit(s)
" "$JS" "$(curl -sk -m 30 "$H/$JS" | grep -o 'localhost:[0-9]*' | wc -l)"
printf "%-34s %s
" "resume upload size limit (6 MB, expect 400/413 not 502)" "$(head -c 6000000 /dev/zero > big.pdf; curl -sk -m 60 -b c.jar -X POST "$A/candidates/me/resume" -H "Origin: $H" -F "resume=@big.pdf;type=application/pdf" -o /dev/null -w '%{http_code}')"
