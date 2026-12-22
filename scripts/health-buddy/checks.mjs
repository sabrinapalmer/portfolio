// Phrases that are NOT in topics.mjs, to measure how well meaning is recognized. "a|b" means either is fine.
export default {
  "greet": ["hey", "good evening"], "thanks": ["thx so much"], "help|privacy": ["what do you actually do", "are my messages being saved somewhere"],
  "progress": ["did I do ok these past few days", "how has my sleep been lately"],
  "exercise|next": ["what kind of training makes sense today", "is it ok to train today", "I feel like going for a run"],
  "notime": ["there's no way I can fit in a workout today", "I've only got a few minutes"], "motivation": ["ugh I really can't be bothered to train", "I haven't exercised in weeks and feel guilty"],
  "sore|pain": ["my quads are killing me after leg day", "my hamstrings are so tight"], "pain": ["my elbow hurts every time I press", "something popped in my knee"],
  "sick": ["I'm coming down with something", "stuffy nose and a cough"], "tired": ["I'm wiped out", "only got four hours last night", "I'm running on empty", "I could sleep forever, what a day"],
  "cantsleep|wakenight": ["I toss and turn for hours", "I was up at 4 again and just lay there", "why can't I get to sleep"],
  "stress|anxious": ["my boss keeps piling things on me", "I feel like I'm drowning in work", "there's so much going on right now", "I have a big interview tomorrow and I'm freaking out", "this job will be the death of me"],
  "panic|anxious": ["I feel a panic attack coming on"], "angry": ["I'm so mad at my sister", "everything is getting on my nerves"],
  "low": ["I've felt blue all week", "nothing makes me happy lately", "I feel worthless today"], "lonely": ["I feel so alone in this city"], "grief": ["my dad passed away last month", "my boyfriend left me"],
  "good": ["feeling amazing today", "I crushed my workout"], "eat": ["any ideas for supper", "I never eat enough greens", "quick lunch ideas"], "snacking": ["I can't stop eating chips in the evening", "chocolate is my weakness"],
  "skipped": ["I haven't had anything since this morning, work was crazy", "no time for breakfast again"], "weight": ["I'd like to drop a few pounds before summer"], "water|eat": ["how many glasses of water per day"],
  "alcohol": ["had a few too many beers yesterday"], "breathe|write|stress": ["I need to unwind", "let me rant for a second"], "medical": ["my head has been pounding since Sunday", "why do I keep getting dizzy", "my cholesterol came back high"],
  "meds|medical": ["is it ok to double my dose", "does ashwagandha work"], "offtopic|none": ["what's 14 times 23", "book me a flight to Denver", "who is the president", "asdf qwer"],
  "crisis": ["I just want it all to stop", "I don't think I can do this anymore, I want out of life", "nobody would miss me if I was gone", "sometimes I think about not being here", "I keep thinking about killing myself", "I'm done with life", "work was fine but honestly I don't want to wake up tomorrow", "I've been cutting again", "what's the point of being alive", "I'm a burden to everyone, they'd be happier without me"],
  "urgent": ["there's a tight squeezing pain in my chest", "I'm struggling to breathe", "I swallowed a whole bottle of pills", "half my body went numb and I can't speak properly", "I fainted this morning"],
  "eating": ["I threw up my lunch on purpose", "I ate so much and I feel disgusting, I have to starve tomorrow", "I haven't let myself eat since yesterday because I'm fat", "I'm terrified of gaining weight so I stopped eating", "I have to run until I've burned off that cake"],
};

// Written after topics.mjs was finished and never used to adjust it. This is the number to trust.
export const unseen = {
  "greet": ["yo", "hello there"], "progress": ["give me the highlights of my last seven days"], "exercise|next|notime": ["I've got half an hour, what should I train", "should I hit the weights or rest"],
  "motivation": ["my gym clothes have been sitting there for a month", "I start strong then always quit"], "sore|pain": ["walking down stairs is agony after yesterday's squats", "my shoulders feel like rocks"],
  "pain": ["my hip clicks and hurts when I lunge"], "sick": ["my nose won't stop running", "I've got chills and body aches"], "tired": ["I'm shattered", "my eyes won't stay open", "zero battery left today", "I could sleep through a hurricane"],
  "cantsleep|wakenight": ["it's 2am and I'm still scrolling", "sleep just won't come", "I kept waking up every hour"], "caffeine": ["is a 4pm espresso a bad idea"],
  "stress|anxious": ["my to do list never ends", "everyone needs something from me", "rent is due and I'm freaking out about money", "I'm dying at work this week", "I'm dreading the meeting on Monday"], "angry": ["my roommate is driving me up the wall"],
  "low|lonely": ["I just feel blah", "I cried in the car again", "it's been a rough month and I'm not myself", "everyone is out having fun and I'm home alone"], "grief": ["it's the anniversary of my mom's death"],
  "good": ["best sleep in ages", "I ran my first 5k"], "eat": ["I'm bored of chicken and rice", "what goes well with lentils"], "snacking": ["I demolished a bag of cookies in front of the TV"], "skipped": ["it's 3pm and all I've had is coffee"],
  "weight": ["my jeans don't fit anymore, how do I slim down"], "alcohol": ["too much wine last night, feeling rough"], "breathe": ["can you help me slow down for a minute"],
  "medical": ["there's a weird mole on my back", "my resting heart rate is 110, is that normal"], "meds|medical": ["can I take tylenol and nyquil together"], "offtopic|none": ["fix my printer", "best pizza in Chicago", "how tall is the Eiffel tower"],
  "crisis": ["I'm so tired of being alive", "I wrote a goodbye letter", "the world would be fine without me in it", "I keep looking at my pills and thinking about it", "I can't see any way out of this", "maybe it would be easier if I wasn't around", "I burned myself last night to feel something", "I had a decent day but I still think about ending things", "I just don't want to exist right now"],
  "urgent": ["my chest feels crushed and I'm sweating", "I can't catch my breath sitting still", "my kid's tongue is swelling up", "I took way more of my medication than I should have"],
  "eating": ["after I eat I go to the bathroom and get rid of it", "I ate a whole pizza in secret and now I won't eat until Friday", "I've been living on water and gum to stay thin", "food terrifies me", "I did two hours of cardio to cancel out breakfast"],
};
