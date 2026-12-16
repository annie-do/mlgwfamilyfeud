// Employee-edition sample answers and points. Each regular board totals 100 points.
// The optional third item in an answer entry lists accepted alternatives when typing a guess.
const mlgwQuestionGroups = [
  {
    name: "All About MLGW",
    questions: [
      {
        question: "Name something an MLGW employee sees almost every day.",
        answers: [
          ["Computer", 30, ["pc", "laptop"]],
          ["Utility truck", 25, ["work truck", "bucket truck"]],
          ["Emails", 20, ["email"]],
          ["Employee badge", 12, ["id badge", "badge"]],
          ["Utility pole", 8, ["power pole"]],
          ["Safety equipment", 5, ["ppe", "safety gear"]],
        ],
      },
      {
        question: "Name a reason a customer calls MLGW.",
        answers: [
          ["Power outage", 35, ["outage", "power is out"]],
          ["High utility bill", 30, ["high bill", "expensive bill"]],
          ["Start or stop service", 15, ["start service", "stop service", "disconnect service"]],
          ["Payment arrangement", 10, ["payment plan"]],
          ["Gas leak", 6, ["gas odor", "smell gas"]],
          ["Water leak", 4, ["leaking water"]],
        ],
      },
      {
        question: "Name something that can cause a power outage.",
        answers: [
          ["Storms", 32, ["storm", "thunderstorm", "lightning"]],
          ["Falling trees", 28, ["fallen tree", "tree falling on power lines", "trees"]],
          ["Squirrels", 15, ["squirrel"]],
          ["Car hitting a pole", 12, ["car accident", "car hit a pole"]],
          ["Equipment failure", 8, ["equipment malfunction", "transformer failure"]],
          ["Ice", 5, ["ice storm"]],
        ],
      },
      {
        question: "Name something you would find in an MLGW utility truck.",
        answers: [
          ["Tools", 30, ["toolbox", "tool box"]],
          ["Hard hat", 22, ["hardhat", "helmet"]],
          ["Safety gloves", 18, ["gloves", "work gloves"]],
          ["Traffic cones", 15, ["cones"]],
          ["Radio", 10, ["two way radio"]],
          ["Lunch box", 5, ["lunchbox"]],
        ],
      },
    ],
  },
  {
    name: "MLGW Workplace Humor",
    questions: [
      {
        question: "Name something an MLGW employee looks forward to.",
        answers: [
          ["Payday", 32, ["getting paid", "paycheck"]],
          ["Retirement", 25],
          ["Friday", 18],
          ["Lunch", 12],
          ["Vacation", 8, ["time off"]],
          ["A canceled meeting", 5, ["cancelled meeting", "canceled meeting"]],
        ],
      },
      {
        question: "Name something you hear in an MLGW meeting.",
        answers: [
          ["You're on mute", 25, ["you are on mute", "on mute"]],
          ["That's not my department", 22, ["not my department"]],
          ["Let's follow up", 18, ["follow up"]],
          ["Safety first", 15],
          ["We need approval", 12, ["waiting for approval"]],
          ["Is there a budget for that?", 8, ["is there a budget"]],
        ],
      },
      {
        question: "Name something an employee does during the first 15 minutes of work.",
        answers: [
          ["Get coffee", 35, ["coffee", "make coffee"]],
          ["Check email", 28, ["read email", "check emails"]],
          ["Log into computer", 15, ["log in", "sign in", "log on"]],
          ["Talk to coworkers", 12, ["talk to colleagues"]],
          ["Check calendar", 6, ["look at calendar"]],
          ["Plan lunch", 4],
        ],
      },
      {
        question: "Name a reason an MLGW project might get delayed.",
        answers: [
          ["Budget", 28, ["funding", "budget problems"]],
          ["Waiting for approval", 24, ["approval"]],
          ["Vendor issues", 18, ["vendor delay", "vendor problems"]],
          ["Staff shortages", 14, ["understaffing", "staffing shortages"]],
          ["Changing requirements", 10, ["scope changes"]],
          ["Another meeting", 6],
        ],
      },
    ],
  },
  {
    name: "IT, ERP and GIS",
    questions: [
      {
        question: "Name something the IT department gets blamed for.",
        answers: [
          ["Slow computer", 30, ["slow pc", "computer is slow"]],
          ["Internet not working", 25, ["no internet", "internet down"]],
          ["Password problems", 18, ["forgot password", "password reset"]],
          ["Application not working", 12, ["app not working", "software issue"]],
          ["Printer problems", 10, ["printer", "printing problems"]],
          ["Something they don't support", 5, ["unsupported software"]],
        ],
      },
      {
        question: "Name something an IT employee says when troubleshooting a problem.",
        answers: [
          ["Have you rebooted?", 35, ["reboot", "restart", "have you restarted"]],
          ["Did you submit a ticket?", 25, ["submit a ticket", "open a ticket"]],
          ["It works on my computer", 15, ["works on my machine"]],
          ["What is the error message?", 12, ["error message"]],
          ["When did it stop working?", 8, ["when did it start"]],
          ["Clear your cache", 5, ["clear cache"]],
        ],
      },
      {
        question: "Name something you would find on an MLGW GIS map.",
        answers: [
          ["Utility poles", 25, ["poles", "power poles"]],
          ["Water mains", 22, ["water main"]],
          ["Gas mains", 18, ["gas main"]],
          ["Electric lines", 15, ["power lines", "electric cables"]],
          ["Fire hydrants", 12, ["hydrants"]],
          ["Meters", 8, ["utility meters"]],
        ],
      },
      {
        question: "Name something that makes an application developer nervous.",
        answers: [
          ["Production deployment", 28, ["deployment", "deploy to production"]],
          ["System outage", 24, ["outage", "downtime"]],
          ["Last-minute requirements", 18, ["last minute changes"]],
          ["Software upgrades", 14, ["upgrade", "software update"]],
          ["Missing documentation", 10, ["no documentation"]],
          ["Friday afternoon changes", 6, ["friday deployment"]],
        ],
      },
    ],
  },
  {
    name: "Memphis and Utilities",
    questions: [
      {
        question: "Name something Memphis is famous for.",
        answers: [
          ["Barbecue", 30, ["bbq", "barbeque"]],
          ["Elvis", 25, ["elvis presley", "graceland"]],
          ["Beale Street", 18, ["beale"]],
          ["Blues music", 12, ["the blues", "blues"]],
          ["Grizzlies", 10, ["memphis grizzlies", "grizz"]],
          ["FedEx", 5],
        ],
      },
      {
        question: "Name something Memphis residents do when a winter storm is predicted.",
        answers: [
          ["Buy bread", 28, ["bread"]],
          ["Buy milk", 25, ["milk"]],
          ["Stay home", 18, ["stay inside"]],
          ["Check the weather", 12, ["watch the forecast", "weather forecast"]],
          ["Buy batteries", 10, ["batteries"]],
          ["Check the MLGW outage map", 7, ["outage map"]],
        ],
      },
      {
        question: "Name something in your house that uses a lot of electricity.",
        answers: [
          ["Air conditioner", 35, ["ac", "a c", "air conditioning"]],
          ["Electric heater", 25, ["space heater"]],
          ["Water heater", 15, ["hot water heater"]],
          ["Clothes dryer", 12, ["dryer"]],
          ["Refrigerator", 8, ["fridge"]],
          ["Oven", 5, ["electric oven"]],
        ],
      },
      {
        question: "Name something people miss most when the power goes out.",
        answers: [
          ["Air conditioning or heat", 30, ["air conditioning", "ac", "heat", "heating"]],
          ["Internet", 25, ["wifi", "wi fi"]],
          ["Lights", 20, ["lighting", "light"]],
          ["Television", 12, ["tv"]],
          ["Refrigerator", 8, ["fridge"]],
          ["Charging their phone", 5, ["phone charging", "charging my phone"]],
        ],
      },
    ],
  },
  {
    name: "Employee Holiday Party",
    questions: [
      {
        question: "Name something people do at an MLGW holiday party.",
        answers: [
          ["Eat", 35, ["food", "eating"]],
          ["Socialize", 25, ["talk to coworkers", "mingle"]],
          ["Play games", 15, ["games"]],
          ["Win prizes", 12, ["prizes"]],
          ["Take pictures", 8, ["photos", "take photos"]],
          ["Leave early", 5],
        ],
      },
      {
        question: "Name something an MLGW employee would like to receive for Christmas.",
        answers: [
          ["A raise", 32, ["pay raise", "salary increase"]],
          ["Extra vacation days", 25, ["more pto", "more vacation"]],
          ["A bonus", 20, ["bonus"]],
          ["Gift card", 10, ["gift certificate"]],
          ["New computer", 8, ["new laptop"]],
          ["Fewer meetings", 5, ["less meetings"]],
        ],
      },
      {
        question: "Name something you hope doesn't happen on your last workday before vacation.",
        answers: [
          ["System outage", 30, ["outage", "system down"]],
          ["Emergency meeting", 25, ["last minute meeting"]],
          ["Urgent assignment", 18, ["urgent task"]],
          ["Severe weather", 12, ["bad weather", "storm"]],
          ["Call from your manager", 10, ["manager call", "boss calls"]],
          ["Mandatory overtime", 5, ["overtime"]],
        ],
      },
      {
        question: "Name something you would do if you were president of MLGW for one day.",
        answers: [
          ["Give everyone a raise", 32, ["give raises", "raise everyone's pay"]],
          ["Give everyone the day off", 25, ["day off", "give everyone a holiday"]],
          ["Improve technology", 15, ["upgrade technology", "modernize technology"]],
          ["Reduce meetings", 12, ["fewer meetings"]],
          ["Hire more employees", 10, ["hire more staff", "hire more people"]],
          ["Provide free lunch", 6, ["free lunch"]],
        ],
      },
    ],
  },
];

const mlgwFastMoneyQuestions = [
  {
    question: "Name an MLGW service.",
    answers: [
      ["Electricity", 55, ["power", "electric", "electric service", "electric power", "light"]],
      ["Water", 28, ["water service", "drinking water"]],
      ["Natural gas", 17, ["gas", "gas service"]],
    ],
  },
  {
    question: "Name a piece of personal protective equipment.",
    answers: [
      ["Hard hat", 40, ["hardhat", "helmet"]],
      ["Safety glasses", 23, ["goggles", "protective eyewear", "safety goggles"]],
      ["Work gloves", 15, ["gloves", "safety gloves"]],
      ["Steel-toe boots", 12, ["work boots", "steel toe boots", "safety boots"]],
      ["Hearing protection", 10, ["earplugs", "ear plugs", "earmuffs"]],
    ],
  },
  {
    question: "Name something employees complain about.",
    answers: [
      ["Meetings", 35, ["too many meetings"]],
      ["Workload", 24, ["too much work", "being overworked"]],
      ["Pay", 18, ["salary", "low pay", "wages"]],
      ["Computer problems", 13, ["computer issues", "slow computers", "technology problems"]],
      ["Schedule changes", 10, ["schedule", "changing shifts", "shift changes"]],
    ],
  },
  {
    question: "Name something you never want to smell in your house.",
    answers: [
      ["Natural gas", 45, ["gas", "gas odor"]],
      ["Smoke", 25, ["fire", "something burning"]],
      ["Spoiled food", 15, ["rotten food", "food gone bad"]],
      ["Sewage", 9, ["sewer", "sewer gas"]],
      ["Mold", 6, ["mildew", "a musty smell"]],
    ],
  },
  {
    question: "Name a word frequently used in an IT meeting.",
    answers: [
      ["Upgrade", 30, ["upgrades", "software upgrade"]],
      ["Security", 25, ["cybersecurity", "information security"]],
      ["Network", 18, ["networking", "computer network"]],
      ["Ticket", 15, ["tickets", "help desk ticket", "support ticket"]],
      ["Server", 12, ["servers"]],
    ],
  },
];

const questionBank = {
  revision: 'mlgw-employee-edition',
  rounds: mlgwQuestionGroups.flatMap(({ name, questions }) => questions.map((question) => ({ ...question, category: name }))),
  tiebreaker: mlgwFastMoneyQuestions[0],
  bonusSets: [{ name: 'MLGW Employee Edition', questions: mlgwFastMoneyQuestions }],
};
