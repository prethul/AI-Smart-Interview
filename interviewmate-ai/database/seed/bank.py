"""Run from backend with python ../database/seed/bank.py."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "backend"))
from app.core import db

cases = {
    "Frontend Developer": """a search box displays stale results|request cancellation,sequence IDs
a dialog traps keyboard users|focus restoration,Escape
a news feed jumps during loading|aspect ratio,layout shift
a checkout form loses edits|controlled state,draft persistence
a list of 10000 rows scrolls slowly|virtualization,profiling
a site flashes the wrong theme|server rendering,hydration
a product photo delays the first render|responsive images,resource priority
a menu cannot be used by touch|pointer events,touch target
a React component renders on every keystroke|state locality,memoization
a dashboard loads unused JavaScript|code splitting,lazy imports""",
    "Backend Developer": """a retry creates duplicate orders|idempotency key,unique constraint
stock becomes negative at peak traffic|atomic updates,row locks
a report query slows with table growth|query plan,index
a cached price stays outdated|invalidation,TTL
an event consumer processes messages twice|deduplication,acknowledgement
an API exhausts database connections|pool limits,transaction scope
a migration blocks customer writes|phased migration,lock time
a webhook arrives before its parent record|ordering,reconciliation
an export exhausts memory|streaming,pagination
a downstream outage stalls requests|timeout,circuit breaker""",
    "Full Stack Developer": """a cart differs across browser tabs|server state,cache invalidation
a file upload stops halfway|chunking,resume token
a form reports success before a failed write|optimistic update,rollback
a client release expects a missing API field|version compatibility,contract tests
timestamps differ across devices|UTC,local formatting
a profile change leaves stale pages|revalidation,cache key
two users edit one document|version checks,conflict resolution
a chat misses messages on reconnect|cursor,replay
a filtered URL loses state after reload|query parameters,server filtering
a login expires during checkout|session renewal,draft state""",
    "Python Developer": """a default list accumulates past calls|mutable defaults,None sentinel
a generator returns nothing on reuse|iterator exhaustion,lazy evaluation
a coroutine blocks other tasks|event loop,blocking IO
a large CSV exhausts memory|chunking,generators
a package works only on one machine|virtual environment,dependency pinning
a shallow copy changes nested data|shared references,deep copy
a service leaks file handles|context manager,cleanup
a loop of lambdas returns the same value|late binding,closure
a threaded calculation gains no speed|CPU bound,multiprocessing
a money total drifts after rounding|Decimal,rounding policy""",
    "IT Support Engineer": """a laptop cannot reach the office network|link status,DHCP
a printer stays offline|print queue,connectivity
a user cannot hear meeting audio|output device,volume mixer
a workstation runs out of storage|disk usage,safe cleanup
a second display is blank|input source,display settings
a mail client stops synchronizing|service status,account settings
a computer freezes after an update|event logs,rollback
a shared folder is unavailable|network path,permissions
a keyboard types unexpected characters|keyboard layout,input language
a video call repeatedly drops|packet loss,wireless signal""",
    "Network Engineer": """clients get self-assigned IP addresses|DHCP lease,relay
a site works by IP only|DNS resolver,record
two VLANs cannot communicate|inter-VLAN routing,tagging
a branch experiences intermittent latency|jitter,utilization
a redundant switch link causes a loop|STP,bridge priority
large packets fail across a tunnel|MTU,fragmentation
two routers disagree on a path|routing metric,convergence
wireless clients roam poorly|channel overlap,signal strength
one subnet has no internet|default route,NAT
a link reports many CRC errors|physical layer,cabling""",
    "SQA Engineer": """a checkout test intermittently fails|deterministic data,explicit wait
a defect appears only on mobile|device matrix,viewport
a release has limited regression time|risk based testing,smoke suite
an age field accepts invalid values|boundary values,equivalence partitions
a reported defect cannot be reproduced|environment,steps
a test passes despite broken behavior|assertions,negative case
an API response changes shape|schema validation,contract testing
a localized form truncates text|pseudo localization,layout
a deployment slows search|load testing,percentiles
two automated tests interfere|isolation,fixtures""",
    "Data Analyst": """a sales join doubles revenue|join cardinality,grain
a conversion rate suddenly drops|denominator,segmentation
a dashboard misses recent records|freshness,timezone
a mean hides extreme values|median,distribution
a survey underrepresents rural users|selection bias,weighting
a chart suggests a misleading increase|axis scale,baseline
a cohort shrinks unexpectedly|retention window,missing data
an experiment shows a tiny uplift|confidence interval,effect size
a spreadsheet contains duplicate customers|matching key,deduplication
monthly totals disagree across teams|metric definition,filters""",
    "AI/ML Engineer": """validation accuracy greatly exceeds production accuracy|leakage,distribution shift
a classifier ignores rare events|class imbalance,recall
a model memorizes training samples|overfitting,regularization
a prediction service slows under load|batching,latency
a feature changes after deployment|drift monitoring,training skew
a retrieval system misses relevant documents|chunking,recall at k
a chatbot invents citations|grounding,source validation
a forecast uses future observations|temporal split,leakage
a classifier gives unreliable probabilities|calibration,reliability diagram
a training run cannot be reproduced|random seeds,data versioning""",
    "HR and Behavioral": """a teammate disagrees with your plan|active listening,shared goals
a deadline moves forward|prioritization,communication
a client changes requirements|clarification,scope
your mistake delays a release|ownership,recovery
a new colleague needs help|mentoring,follow up
two managers assign competing priorities|alignment,trade offs
a customer is unhappy with your work|empathy,resolution
you receive difficult feedback|reflection,action plan
a handoff misses important details|documentation,confirmation
your proposal is declined|adaptability,learning""",
}
prompts = [
    ("Easy", "What would you check first if {}? Why?", "first step"),
    (
        "Easy",
        "How would you explain the impact when {} to a non-specialist?",
        "plain language",
    ),
    ("Easy", "What two questions would you ask when {}?", "clarification"),
    (
        "Medium",
        "Suppose {}. Describe a practical response and how you would verify it.",
        "verification",
    ),
    ("Medium", "If {}, how would you distinguish two plausible causes?", "evidence"),
    (
        "Medium",
        "Imagine {}. What would you document for a teammate taking over?",
        "handoff",
    ),
    (
        "Medium",
        "When {}, what would you measure before and after your intervention?",
        "metric",
    ),
    (
        "Hard",
        "Assume {} during a critical launch. Contrast immediate mitigation with a lasting solution.",
        "trade-offs",
    ),
    (
        "Hard",
        "Suppose {} again after an apparent fix. How would you challenge your original assumption?",
        "counterexample",
    ),
    (
        "Hard",
        "If {} across multiple teams, what preventive control would you propose and what could go wrong?",
        "risks",
    ),
]
if __name__ == "__main__":
    with db() as d:
        rows = [
            (
                role,
                "Behavioral" if role.startswith("HR") else "Technical",
                level,
                "English",
                prompt.format(case),
                concepts.split(","),
                [criterion, "role-specific reasoning", "clear explanation"],
            )
            for role, items in cases.items()
            for line in items.splitlines()
            for case, concepts in [line.split("|")]
            for level, prompt, criterion in prompts
        ]
        assert len(rows) == 1000
        with d.c.cursor() as cur:
            cur.executemany(
                "insert into question_bank(job_role,category,difficulty,language,question,expected_concepts,rubric) values(%s,%s,%s,%s,%s,%s,%s) on conflict do nothing",
                rows,
            )
        print(d.val("select count(*) from question_bank"))
