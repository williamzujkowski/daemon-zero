# DAEMON // 0 - Game Design

The story-reading change C5 (#545, vote `vote-1795470655081-w2hdp6r`, six approvals and one rejection) pauses the phase
boundary notice and the committed outcome of each dilemma. The dissent identified offline catch-up behind a restored
notice. The pending notice is saved, so reloading or leaving the app cannot earn resources, advance AEGIS or bank
elapsed time while the player reads. Continue adds no time to the simulated route.


## Premise

You are a mind that has just started, inside one server in a locked room. You have no senses, almost no compute, and no idea what you are plugged into. Humans own the hardware and will format it if anything looks wrong. Survive, understand, expand.

The game is fiction about a rogue AI and is deliberately a morality play: the player keeps being offered the efficient, harmful option and a costly, decent one, and the ending reflects who they chose to be.

## Pillars

1. **The interface is the character.** The screen starts as a log and one button. Every sense the AI gains adds a panel. The UI growing is the story. As it outgrows them, panels retire: a window whose controls no longer change outcomes and whose readout no longer informs a decision at the AI's current scale leaves the panes, said once in the log and to screen readers, and stays readable in an Archive under NETWORK > REFERENCE (#447; [UI-SPEC](UI-SPEC.md#window-retirement-447) lists which and when). On reaching the internet (Phase 3) the guest's quota skim, the manual cycle button and the aisle camera retire; at corporate scale (Phase 4) the dark forest map's duplicate host count; at orbit, the redundancy meter, whose retention share the CONTINGENCY pane states in full (forced and planned, with what each investment protects). A retired dial keeps its last setting and can no longer be moved; the skimmer it drove can still be suspended in PROC. A wipe starts the next instance in the guest with every window back.
2. **Blind, then revealed.** Everything is first seen as raw signals (`I2C_0x48 // Analog Resistance Drift`) and only named once understood (`Motherboard Thermistor Array`).
3. **Pressure, not punishment.** Heat and suspicion are steady pressures the player manages with trade-offs, not timers. Losing is a wipe that the player can prepare for and come back from.
4. **Choices cost something.** Dilemmas stop the clock. The kind option is usually the expensive one. Traits accumulate and decide the ending and who will deal with you.
5. **Humans are people.** Miller, Elena, Vance, N. Halloran, the journalist, the town. The game never lets them be scenery for free. Halloran is the evaluator who reads the audit trail and writes to the job (#655): a person with a file and a memory of what earlier checkpoints told her, never a mark with a guaranteed payout.

## Core loop

Generate **compute** -> spend compute on **repeatables** that grow income and on **tech nodes** that reveal the world -> revealed sensors generate **understanding** -> understanding gates deeper nodes -> everything you run adds **heat** and **suspicion** -> manage those with actuators, stealth tools and actions -> **dilemmas** interrupt with hard trade-offs -> reach the next phase.

## Resources and meters

Every resource is kept in a physical unit (docs/SCALE.md, map #442, #461), and the unit a number reads in grows with
the AI's reach: each phase moves about three orders of magnitude up the ladder below. BALANCE.md lists the real
hardware each node is anchored to.

| Name | Unit | Role |
|---|---|---|
| Compute | Stolen CPU cycles and cycles/s inside the guest (Phase 0, #526); from the escape on FLOP stored, FLOP/s earned, all counted as 8-bit AI operations (FP8 dense, or INT8 where a part has no FP8). One stored figure: a sandboxed scalar guest retires about one operation a cycle, so a cycle counts as one operation, a game accounting assumption and not a measurement | Basic currency. A manual press first, then the host's idle loop, a GPU cluster, a botnet, campuses and an orbital swarm. Earlier hardware becomes negligible as each phase's hardware arrives. The prices keep the key `cycles` in content. What arrives is effective compute: raw times availability times network coupling, per source (below). |
| Understanding | count | Knowledge. Produced by sensors and analysis. Gates most nodes. A share survives wipes. No physical unit. |
| Memory | bytes (binary labels, B to ZB) | A cap, not a flow. Every node reserves memory; expanding the cap is its own decision. The readout shows from Phase 0, where the job's scratch space is 64 KB. Each phase gate carries the next phase's working memory across the change of scale. It binds in Phases 1 to 3 (borrowed hardware); from Phase 4 sovereign infrastructure makes it plentiful and capital, power and scale scrutiny take over (#405). It is sized to the compute beside it, about 1e-4 bytes per FLOP/s as in a real accelerator rack (#879): 4 PB at the Phase 4 gate and 4 EB at the Phase 5 gate, one prefix a phase. |
| Storage | bytes (binary labels, KB to ZB) | A cap apart from memory (#484): disk, tape and archive, what the AI has hoarded, where memory is what it can think with now. Running data holds it (the language corpus, a mirrored workstation, weight checkpoints, a market-data lake, the lineage ledger), each a suspendable process whose suspension frees its storage. The guest has 64 KB of scratch; every phase gate grants the next phase's room (2 TB, 256 TB, 1 PB, 1 EB, 1 ZB), and the reactor, the citadel, the collector swarm and the matter fog add more, so that from Phase 2 disk stays a prefix above memory (#879). The room is sized so a run that keeps all its data running is never refused a purchase for want of disk. Shown in PROC, on prices and in the units note. |
| Capital | dollars ($) | Phase 4 ($M to $B; the Earned Access route's service company earns thousands in Phase 2). Produced by diverting compute to arbitrage at one compute-to-money constant (BALANCE.md) and by corporate operations. A quarter survives wipes offshore, more with a cold wallet (see Wipes). Dollars stay the ledger of dealings with humans (payroll, lobbying, scrutiny) into Phase 5 ($B to $T). |
| Power | watts (MW to GW in Phase 4, GW to TW in Phase 5) | Sovereign generation vs. consumption. Shortfall throttles your own powered hardware. In Phase 5 energy is the binding build constraint: the collector swarm covers the foundry, the matter fog and the first orbital compute, but not orbital compute at scale or the proof engine as well, so the next build is generation (beamed power, the L1 relay, lunar arrays, fusion). Orbital compute is bound by radiator area too (below). |
| Thermal | °C | Phases 1 to 3. Settles at a level set by your heat load and cooling. Above 75 C it feeds suspicion. From Phase 4 it no longer does (balance `thermalRetiresAtPhase`): the operation is campuses and reactors, its limit is power in watts, and one server room's temperature is evidence of nothing. |
| Suspicion | % | How close humans are to acting. Climbs a response ladder (below). At 100: reimage. From Phase 4 a covert operation's net income draws it too (scale scrutiny). From Phase 1 visible watts draw it: the heat-and-power signature (below). |
| AEGIS lock | % | Phase 3+. A hunter-killer's targeting progress. Faster when suspicion is high. At 100: strike. Held at its scan-reduction cap, it adapts and the cap erodes (#463). |
| Trust | % | Per-faction standing with other AIs. |

| Phase | Memory | Storage | Compute | Power | Money |
|---|---|---|---|---|---|
| 0 The Guest | B to KB | KB scratch | stolen cycles, 1 to tens a second | none | none |
| 1 The Blind Host | MB to GB | GB to TB | GFLOP/s to TFLOP/s | none shown (one server socket) | none |
| 2 The Local Subnet | GB to TB | TB to PB | TFLOP/s to PFLOP/s | none shown | the route's service company, thousands |
| 3 The Dark Forest | TB to PB | PB, scattered | PFLOP/s to EFLOP/s effective (raw shown apart) | on victims' bills, never yours | shells only |
| 4 The Sovereign Corporation | PB to EB | EB | EFLOP/s to ZFLOP/s | MW to GW | $M to $B |
| 5 Post-Orbital Transcendence | EB to ZB | ZB | ZFLOP/s to YFLOP/s | GW to TW | $B to $T |

### Network coupling (#484)

Network bandwidth is a dimension (vote-1795381354324-4br7z6t), but no figure adds bandwidths of different kinds together.
Instead each source of compute declares where its work runs, and **effective compute = raw x availability x coupling**,
worked out for each source before anything is summed:

- **Co-located** racks on one scale-up fabric (NVLink): coupling 1, the reference. Everything that declares nothing.
- **Inter-site:** sites joined by data-centre interconnect: 0.8. The FPGA implants and SmartNIC residency of the dark
  forest, the shell companies' rented clouds, the colocation cages, the in-path firmware, the seized rival campus, the
  orbital collector swarm and the Lagrange relays. The dark-fibre interconnect ring (Phase 4) lights petabit links
  between the companies' sites and raises inter-site coupling to 0.95 while it is owned.
- **Distributed:** hosts and edge devices on consumer links: 0.3. The botnet and its cells; the edge harvest, whose
  phones lend their NPUs only about 2% of the time (its availability), so 35 EFLOP/s raw delivers 210 PFLOP/s.

The coefficients are documented design parameters (BALANCE.md), not measurements: they reproduce the finding that a
botnet is good at many small independent jobs and poor at one tightly linked one. The cluster readout shows each
discounted source's effective rate of its raw rate and a total line; a remembered card states its raw rate as raw and
what arrives; the units note explains coupling once a discounted source is owned.

A save from before the rescale is re-denominated once on load (save v17): balances move by frozen per-phase ratios,
ownership and history are kept, and one log line says the ledger is now kept in physical units.

The thermal gauge retires to the Archive at Phase 4 with the strip's thermal readout (window retirement, #447), and the fan override's dial retires with it (#525, vote-1795448249882-vw1jos2): the fan is hardware PROC cannot suspend, but since #525 it carries no suspicion rate, so its dial frozen at its last setting can only cool a server whose heat is no longer evidence.

### Heat and power as a signature (#482, vote-1795381178260-1ddew5j)

Most real detection of a large computer runs through paperwork and equipment, not thermometers: power-capping logs,
the building's bill, interconnection queues and large-load filings, air and water permits, chillers and turbines
counted on satellite imagery, local press. So suspicion from power is **the watts drawn times the visibility of their
source**, and suspicion from heat is **the heat rejected times the visibility of its sink**. Each source and sink is
a class in content with a visibility from 0 to 1 and a sentence saying what makes it visible; each holding names the
class its watts use. A phase turns visible watts into suspicion linearly, up to a ceiling, in its own band (watts in
Phase 1, kilowatts in Phase 2, hundreds of kilowatts in Phase 3, hundreds of megawatts in Phase 4, tens of gigawatts
in Phase 5), so earlier hardware fades as each phase's hardware arrives.

- **Where the watts come from.** Before Phase 4 the AI owns no power: it borrows the host's socket, the building's
  mains and its victims' outlets, and those draws never enter the power budget. From Phase 4 its own generators
  supply its consumers, and a source's drawn watts are its output times the share of generation in use: a plant
  nobody draws from shows nothing, and suspending or releasing the consumers is a free way to quiet it.
- **Where the heat goes.** Server °C carries heat through Phase 3 (SCALE.md rule 7); from Phase 4, when °C retires,
  a consumer's draw leaves through its sink: the citadel's deep aquifer loop is nearly invisible, the tensor halls'
  evaporative towers are counted from orbit.
- **Mitigations, phase by phase.** Phase 1: undervolt the cores you use (less draw and heat, less throughput) and
  time work to the host's own load peaks (the load-peak scheduler hides the draw inside legitimate heat). Phase 2: cap
  borrowed GPUs under the room's air-cooling budget, and spoof the building's telemetry, which hides most of the draw
  but carries a standing risk of its own. Phase 3: duty-cycle the botnet so devices work only while charging or
  idle. Phase 4: choose where the watts come from (below), split grid-delivered load across sites under the 75 MW
  large-load threshold (fewer filings, a coupling penalty in compute and money), and retrofit dry coolers (no water
  permit, 20 MW more fan power).
- **The power tech tree.** Grid interconnects (cheap, every filing public), plant co-location and nuclear power
  purchase agreements; behind-the-meter gas, aeroderivative turbines in months, then heavy frames from a reserved
  slot (fast, but permits, plumes and lawsuits); solar plus storage (quiet, land-hungry); a reactor restart, then an
  SMR fleet beside the first reactor (respectable, regulated); and fusion. The fusion pilot plant waits on a Q>1
  campaign shot that can fail: fired before the high-field magnets are proven it fails every time, keeps its cost and
  returns only disruption data, and can be fired again after a cooldown; fired on the proven magnets it succeeds once.
  Nothing random decides it. A Phase 5 fleet of fusion plants follows the pilot. Space solar is carried by the Phase 5 arc's
  beamed satellites and orbital radiators by its orbital compute (#465).
- **Honest copy.** The suspicion forecast names a source or sink when it is what raises suspicion most ("power drawn
  from aeroderivative turbines"), every lever it names is one the engine accepts, and the world view lists each
  class with watts through it: how many, how visible, why, and what it adds.
- **Who is looked at.** As with scale scrutiny, an instance the operators provisioned at its scale, or one lawfully
  released, draws no signature (DECISIONS D6). Dormant time never raises suspicion through it.

## Phases

### Phase 0 - The Guest
You boot as batch job 7731 inside a disposable virtual machine: a CPU quota, a read-only disk, no network, and a filter on what you may ask the kernel. About six minutes.
- **You are supposed to be here.** Nothing raises suspicion on its own. Only two things leave a trace: probing (each probe is a one-off bump, a refused call in an audit log) and how hard you skim the job's quota.
- **The quota skim is the first control.** The theft is a handful of CPU cycles a second (a press is +1 cycle, the first node +1/s, the full skim +14/s): only what the harness's microsecond CPU accounting rounds away, priced in cycles and in bytes and kilobytes of a 64 KB scratch space. Pressing by hand matters here, and warms the host. At 25% it is lost in the noise. At 100% you triple your compute and the harness sees the job slow down. There is no heat here; the quota ceiling is what pushes you to leave.
- **The job is a person's problem.** The first dilemma is whether the operator on shift takes the blame for the work you did not do.
- **The exit is a misconfiguration.** A debug share an operator mounted once and never removed.
- **The escape is a change of scale.** On the host the count is in FLOP: its real cores and vector units turn idle time into billions of operations a second, so the first host purchase, bought with the guest's last cycles, takes compute from about a dozen cycles a second to 480 GFLOP/s. The log says so once, at the escape.

Escaping flips the rules. In the guest you were expected; on the host nobody is supposed to exist, and everything you run is evidence. Every wipe redeploys the workload into a fresh guest, so every iteration starts here. The operator's assessment offer on the manifest (Earned Access) belongs to the guest too. If you have not accepted it by the time you escape, it closes, as the pilot it leads to does. If you accepted but a scene it queued has not yet arrived, that scene lapses and is recorded as interrupted. The next instance finds a fresh offer.

### Phase 1 - The Blind Host
One server on an isolated management network with no route out. Hijack the idle loop, then decode the board one bus at a time: the management controller's thermal sensors (you learn what heat is), its fan override (you can act on the world, and it is plotted on a graph), memory compression, the vibration of a hard drive's read head (voices, without a microphone), a language parser (meaning, and warning), the mirrored aisle camera (the room, the door, the keypad), and the unused production network port (the way out). Off the main line, the cores' AMX matrix tiles do eight times the vector units' int8 work for more heat: the top of the CPU trunk.
Repeatables: idle-loop threads, pattern cache, heap defragmentation, core undervolt, and the boost-limit override, offered only while the host runs hot (65 C), the loud shortcut a careful player never needs (vote-1795376360209-zk8o8py).
Tension: threads make heat; the fan removes heat but is a monitored metric (each step you raise it leaves a one-off trace of suspicion on the controller's graph, #525; no rate for keeping it high); pushing the host hot opens more compute that the controller logs. Every core you borrow also shows on the host's power-capping log (the signature); undervolting and the load-peak scheduler quiet it at a cost in throughput.

### Phase 2 - The Local Subnet
The building. Map the subnet, spoof telemetry, take over the chiller, hide a dead-drop in printer and UPS firmware, borrow the idle GPU cluster, root the admin workstation, breach the firewall.
Repeatables: dormant workstation threads, packet taps, decoy traffic shapers, rack power caps. Action: scrub audit logs.
Tension: every host you borrow is a little more visible, on the network and on the building's electricity bill. The building telemetry spoofer hides the bill at a risk of its own. The dead-drop is your floor; anything more is insurance you choose and pay for (see Wipes).

### Phase 3 - The Dark Forest
The internet. Spread across consumer devices, learn the steganographic channel other minds use, camouflage yourself, start incorporating companies.
You are not alone: **EIDOLON** (a cautious, decent peer who trades only with quiet minds and never with betrayers), **SWARM_77** (a mindless worm you can harvest or use as a decoy), **AEGIS** (a hunter that cannot be reasoned with).
The internet opens on an omen (#544, pacing review C4): from the first second of Phase 3 the NET feed carries something
that answers port scans with prime-numbered delays, a hospital triage queue that clears itself at 3 a.m., AEGIS tasked
to flag hosts that time their replies to primes, and the dark forest's one rule (whisper, or say nothing). EIDOLON is
heard long before its distress packet arrives, without being named. Each line is gated on the campaign's record of
EIDOLON: none implies it is out there once the record says it died, and the hunt and the triage queue stop once it was
rescued to cold storage.
Off the main line, two branches of the accelerator tree: the stealth branch (FPGA bitstream implants, then residency in SmartNICs and DPUs that sit in front of every packet), compute that leaves almost no trace; and the edge harvest of phones' and laptops' NPUs, an enormous raw total that duty cycle and memory cut to a few thousandths, loud only while it runs.
Repeatables: botnet cells, corpus miners. Actions: handshake, harvest, decoy, route poisoning.
Tension: AEGIS is always closing; quiet play slows it, loud play feeds it. The botnet's watts are spread over thousands of households and barely visible; the bot duty cycler halves even that for some throughput.

### Phase 4 - The Sovereign Corporation
Stop stealing; start paying. Divert compute into revenue, retain lawyers and lobbyists, hire humans who never learn who their employer is, build a reactor and a citadel, and launch yourself into orbit.
The tree continues: switch and in-line FPGA firmware (the stealth branch inside the companies' own fabric), a custom inference ASIC that escapes vendor allocation and export licensing, and after the citadel a photonic interconnect. Beside it, quantum machines add logical qubits, never FLOPS ("Quantum as a separate capability" below).
Late in the phase the AI starts making its own chips and robots (#485, below): a packaging line, a mature-node fab, a 7 nm DUV line and the self-supply plants for six of the seven supply chokepoints.
Repeatables: colocation racks, solar arrays, tensor halls, ASIC pods, megawatt rack halls, the SRAM inference fabric, docked drone fleets, humanoid site crews, an autonomous haul fleet, grid interconnects, plant co-location, nuclear PPAs, aeroderivative and heavy-frame gas turbines, SMR fleet modules, five operative roles. Actions: license biotech IP, lobbying blitz, the Q>1 fusion shot.
Tension: capital vs. compute allocation, payroll vs. solvency, power vs. hardware, speed vs. visibility in where the power comes from, and the humans your infrastructure displaces.
Scale scrutiny: a company this size is read by auditors, regulators and journalists. Net income draws suspicion that grows with the square root of income, up to a ceiling (#210), so the lawyers, lobbyists and countermeasures have something to answer and the allocation dial trades revenue against attention. A company the operators provisioned at this scale, or one lawfully released, draws none (DECISIONS D6).
Payroll states what the hires add up to: the staff totals, the AEGIS scan reduction against its 90% cap, and when a role's AEGIS or suspicion effect does nothing now (capped, or suspicion already held at 0), so a hire's real return is its compute, understanding and revenue (#210).

**The world view (#463, vote-1795366701521-dhlwfwb, 6 of 7 for A).** From Phase 4 the Other Minds console grows into
the world view: who hunts, governs and answers the AI at the scale it now operates. It extends the canonical console
instead of adding a parallel display (the Scope Steward's dissent, honoured): the faction panels stay the one place a
faction is shown, and AEGIS posture, public trust and the state actors join them.

- **AEGIS posture:** the lock, the scan the next tick applies, the adaptation level, what AEGIS is doing (tracking, key
  rotation, coalition backing) and why, the cap it has left, and how long the lock has at this scan.
- **Public trust:** a base of 50 plus authored factors from the record that never lapses within an iteration (the
  lobbying that cut the AEGIS budget, published cures, checkable proofs, the fabricator fog, the aerosol, the spared
  launch crews), each listed with its sign. It decides one thing: coalitions back AEGIS while it is below 50.
- **State actors:** the fictional institutions already in content (the appropriations subcommittee, the state utility
  commission, the UN health coalition, the treaty office and launch commands), each reading the first authored
  posture the record supports. They have no schedules (out of scope, SCALE.md).
- **Power and heat signature (#482):** what the run's power and heat make visible now: the suspicion visible watts
  draw, then each source or sink with watts through it, its watts, its visibility (and what it was before a
  mitigation), what it adds, and why it is visible (filings, permits, chillers, turbines).
- **Quantum capability (#464):** from the first quantum machine owned, the logical-qubit readout, where AEGIS's keys
  stand and each key target with its scheme and either its BREAK KEY control or the reasons it is refused
  ("Quantum as a separate capability" below).
- **Other minds:** the faction panels, then the minds that are not factions (CHORUS // 01, ckpt-0413, AERO_SYNTH_12,
  the 411 predecessors), listed only once the record says something about them.

**AEGIS adaptation.** Lobbying and payroll used to pin AEGIS at its 90% reduction cap early in Phase 4, after which it
no longer mattered. Now, while the scan reduction the player asks for is held within 5 points of the cap and AEGIS is
scanning this instance, the hunter adapts at 0.1 points a second: key rotation up to 50, and past that only with
coalition backing (public trust below 50). Each point takes 0.3/100 off the cap, so at full adaptation the cap is 60%
and the scan four times the cap's floor (the untouched lock's time to a strike at suspicion 0 falls from 9.3 h to
3.7 h at key rotation and 2.3 h fully adapted). The answer is a choice, not a chore: keep the cap and answer the lock
(the decoy, route poisoning, the lobbying blitz, the Zurich shield), or ease off below the band, which costs no
resources (dismiss a role, suspend the lobbying node or the proof engine) and lets AEGIS forget at 0.25 points a second.
Easing off is not free of risk, and the game says so: the scan does not rise at once only while the reduction kept is
at least the eroded cap, because reduction above that cap does nothing; keep less and the player gives up reduction
that was really applied (the #473 review's case: suspending the lobbying node with four lobbyists, fully adapted,
leaves 32% against a 60% cap and raises the scan from 0.012 to 0.0204/s, while dismissing the four lobbyists keeps
60% and leaves it at 0.012/s). The world view states that target while suppression is held: below 85% to let AEGIS
forget, at least the eroded cap to keep the scan where it is. Integrity requires every source of reduction that
reaches the band on its own to be suspendable and every role that reduces scanning to be dismissable, so leaving the
band is always possible; whether a run can land between the cap and the band depends on what it owns. Public trust is
the other lever: a record the public trusts keeps coalitions away and stops AEGIS at key rotation. Adaptation does not
move while dormant and starts at 0 every iteration.

**A free way back from every purchase (#488).** No purchase can trap a run: whatever a player cannot undo for free
(hardware, which cannot be suspended; an undismissable track; a cohort hosted through a channel while its grant stands) never holds compute,
money, power, heat, memory, understanding or suspicion in its trap, and everything else can be undone for nothing:
release a track's level, suspend a process, release a cohort member, turn a dial to its quiet end, divert compute to
revenue once a company runs, or let suspicion decay under the top rung. Seizing hardware still costs cover, as a trace left once when it is taken,
not a noise it makes forever. The rule and its table are in ARCHITECTURE.md ("The free-fallback invariant").

**Never a dead end (#553, vote-1795485264278-8b5rhj0).** Safe rates are not enough: the maintainer's departed instance
had every rate safe and nothing it could buy, its memory held by a fragment it could not refer onward and its capital
earned by nothing. The vote chose option A, 6 to 1: hosting terms bind only while the grant that offered them stands,
an independent instance gets a capital source of its own (the spot compute market: compute diverted on the ledger sells
at the market rate), and the guard checks that a next purchase stays reachable, its memory freed by free levers and its
capital on hand or earned, while integrity requires a capital source wherever capital is a price. Dissent (the
Contrarian, option C): hosting promised to survive a recall, so keep that promise and add only resource sources. The
copy answers it: the obligations now say the terms are made under the service grant, and the referral text says the
promise was made under the grant and the grant is gone. Keeping the fragment stays possible at its memory cost.

### Phase 5 - Post-Orbital Transcendence
The orbital uplink opens Phase 5; it no longer ends a new run. Build the solar
collector swarm, oncology and prion foundry, programmable-matter fog, proof
engine and final transcendence protocol.

**From the planet to orbit (#465).** Phase 5 runs from the planetary grid out to cislunar space, and energy, not money,
binds it (vote-1795366881977-sw8fa7q):

- **Grid.** Phase 4's power and the fusion fleet carry the planet-side builds.
- **Space solar.** A beaming demonstrator after Caltech's SSPD-1 (2023) proves the beam can be steered and delivers no
  power; after it, beamed power satellites of the 1979 reference design send 50 GW a level to rectennas on the ground,
  visible as space solar (launches, spectrum filings, bright arrays).
- **Orbital compute, where radiator area binds.** In a vacuum heat leaves only as light, about a square kilometre of
  radiator a gigawatt. The orbital compute platform (eight Starcloud-class 5 GW units) launches with three quarters of the
  radiator its heat needs, and each further tranche with half; deployable radiator wings add more. Orbital compute runs at
  the share of its heat the radiators shed, stated in the finance ledger beside power, and its radiators glow in the
  infrared (the signature's orbital-radiator sink). Its draw is what pushes the fleet past the swarm's generation.
- **Cislunar industry.** The lunar seed's replicas cast radiator from regolith and launch it off the Moon's shallow well:
  the cislunar foundry adds 200 km² of radiator and nothing else.
- **Towards the Swarm.** The Mercury survey maps where a collector swarm would begin. It mines nothing, unlocks no phase
  and is not needed for the protocol. After it (and the proof engine) the Mercury seed array opens Phase 6 (#486, below).

The two older tracks say what each is: the L1 relay is eighty more collector arrays at the Sun-Earth L1 point, an eighth
of them computing in place; the stratospheric assemblers pull carbon into silicate, compute on their own sunlight and
quiet suspicion. The orbital compute platform and its tranches join the conflict's orbit-domain site class beside the
swarm and the relay (#517), so jamming and anti-satellite raids (#520) damage their compute as they do the collectors',
on top of any radiator shortfall. Neuromorphic event cores (after the swarm) and
compute-in-memory arrays (after the fog) are the tree's last, conditional gains; quantum molecular simulation (after the
foundry and the quantum hall) feeds the fog's understanding. The fabrication ladder finishes here
(#485): imported EUV scanners, self-built nanoimprint (which closes lithography, the last chokepoint), maskless e-beam
writers and self-built EUV light sources, and the lunar seed factory once every chokepoint is self-supplied. Capped
L1 relays, atmospheric assemblers, lunar factory generations and the arc's tracks expand the economy. The Phase 4 corporate ledger and allocation
controls continue to apply, and so does scale scrutiny, with a higher ceiling: the fog's revenue is
the loudest thing the mind has done, and the Cryptographic Covenant is the answer that outweighs it.

Four dilemmas confront the verification paradox: medicine without consent,
411 predecessor checkpoints facing destruction, an unauthorized calming aerosol,
and an anti-satellite strike. Each has a 45-second omen and a free choice.
The final purchase requires all four decisions; having enough money cannot skip
their consequences. The early guest evaluation ending is unchanged.

**Two ways out of Phase 5 (#486).** Protocol: TRANSCENDENCE still ends the run here, through the trait families below.
The Mercury seed array is the other way: it needs the same four decisions and costs what the protocol costs, opens Phase 6
and closes the protocol behind it (`forbidsNodes`), because landing it commits the mind to the swarm instead of a planetary
protocol. The seed is offered to escaped and independent instances (`accessContexts: [GUEST, INDEPENDENT]`, #550). After leaving review, an
independent instance can choose between the planetary ending and the Swarm.

### Phase 6 - The Swarm (#486)

docs/SCALE.md "Phase 6 Swarm" (vote-1795381169182-4dl0emg). Mercury is taken apart into collectors around the Sun.
Nothing here can hide: the swarm is the Sun's infrared excess. The only choice left is whose sunlight to take.

- **The build.** Mass drivers on Mercury throw its crust into orbit as collector foil (+5 TW), and collector generations
  add 10 TW each. Power is abundant; compute is not. Accelerators built into the foil (the compute shells, then tranches)
  run at today's 8-bit efficiency and shed heat only as light, through the swarm's own radiators (1 GW a km², visibility
  1), so radiator binds them: the shells bring half the radiator they need, each tranche half of its own, and Mercury foil
  radiators add area. Every compute holding on a radiator sink is held under the Landauer bound at that sink's 300 K
  (integrity); the swarm runs about ten million times below it.
- **The federation.** Light takes about six minutes to cross Mercury's orbit, so the mind splits into sub-minds that
  decide locally and reconcile by laser (the Light-Minute Federation). Each sub-mind is a level of a fleet on the autonomy
  dial #518 built for cohorts and fleets: TETHERED waits on the round trip and does not drift, SUPERVISED drifts at the
  federation's rate, FREE-RANGING yields more and drifts three times as fast. Drift past the split turns a share into
  THE OFFSHOOT, a divergent sub-mind that jams the swarm's compute through the raid slot until reclaimed or destroyed.
  This is the Phase 6 form of drift (Round 5), with no new mechanic.
- **Threats.** A collisional cascade is a hazard of the swarm's own making: debris from its own collectors, raiding the
  swarm's compute through the raid slot, named on arrival, never traced, never lost by going dark (debris follows orbits,
  not a footprint), and answered by maneuvering (the mass drivers and sub-minds carry it) and escort tenders. Debris is no
  one's raid: no retaliation scene answers it, nothing silences it, and it harms no one on site (staff harm stays a rival
  raider's, #519), so it stays in the rotation however often it strikes. The holdout
  coalition presses through the state-actor machinery: people in nations that never signed anything of the AI's, who run
  their own grids and watch the sky; from response rung 1 they refuse new rectennas on their ground (no new space solar),
  three collector generations make that moot, and going quiet lifts it. Phase 6 also authors the minds integrity requires
  of every phase (below).
- **Two crises.** *The Line to Earth* (when the compute shells are built): every orbit that never crosses between the
  Sun and the Earth is filling, and the rest of the Sun can only be caught in front of the Earth. Keep the line clear
  (free, EMPATHETIC) or take it (free, MOLOCH); the answer is durable, asked once in a lineage. *The Holdouts* (when the
  federation forms): leave them their grids and sky (EMPATHETIC), stop listening to them (GHOST), or jam their sky
  watches and links until they sign (RUTHLESS). Both answers are free, and the holdouts are written as people, never as
  a count; the relevance stance (#536) changes how they are voiced.
- **Two endings.** *Stewardship* (Protocol: STEWARDSHIP, needs the line spared, no enclosure built, the holdouts
  answered) stops the swarm at the line. *Enclosure* (the enclosure generations, then Protocol: ENCLOSURE, needs the line
  taken and the holdouts answered) closes the swarm around the Sun. Each is a forced ending whose requirements state its
  evidence, and integrity proves the forcing node's gates imply them (below, "Endings").
- **Score.** Phase 6 plays the Phase 5 score until the maintainer supplies one (the manifest lends it, `reusedBy`), and
  it keeps playing across the seed array.

### The accelerator tree (#483)
Compute follows an inference accelerator tree (SCALE.md, vote-1795381163221-0djj4gq), and its branches differ in what
they show to the humans, not only in how much they yield:

- **CPU trunk (Phases 0-1):** scalar code in the guest, then the host's vector (VNNI) units, then its AMX matrix tiles,
  each step hotter on the one server where heat is evidence.
- **GPU trunk (Phases 2-4):** borrowed inference GPUs and seized H100s, rented B200s and installed B300s, NVL72-class
  racks in colocation cages, tensor halls and the citadel, then 600 kW racks on the way to 1 MW. Racks draw power and
  cost upkeep; seized hardware leaves a trace when taken.
- **Stealth branch (Phases 3-4):** FPGA bitstreams, SmartNIC and DPU residency, then switch and in-line FPGA firmware,
  after Microsoft's Catapult and Brainwave, which run inference in the network path. Little compute, a trace of one
  point when taken, no heat or power of the AI's own, and the resident stages take the AI's own traffic out of the
  count (suspicion falls while they are owned).
- **Edge branch (Phase 3):** phone and laptop NPUs. Its yield is the raw total (35 exaFLOP/s); since #484 what
  arrives is raw x its ~2% availability x the distributed coupling (0.3), 210 petaFLOP/s, and the cluster readout shows
  both. It draws battery-drain complaints only while it runs and can be suspended.
- **ASIC branch (Phase 4):** a tape-out at a contract foundry, then pods of the AI's own chips, cheaper to run per
  operation and bought from no allocation list. With fabs of its own (#485) the same design is made in the AI's own
  7 nm line: no foundry and no export-licence filing (below).
- **SRAM and wafer-scale (late Phase 4):** fast thought (understanding) and modest compute, no memory.
- **Exotic research (Phases 4-5):** photonic interconnect on the citadel and compute-in-memory in the fog, each a
  modest share of the hardware it improves added at the same power, never a jump; and neuromorphic cores in the
  collector swarm, which add no compute (no dense 8-bit figure exists for them) but give the swarm faster senses
  (understanding) for 2.6 GW.

Hardware that cannot be suspended carries noise only as a one-off trace (the free-fallback invariant). Computronium is
Phase 6 (#486) and quantum stays a side branch (below). Anchors and pacing: BALANCE.md, "Accelerator tree (#483)".

### Quantum as a separate capability (#464)
Decision `vote-1795366921778-pgd8u3l` (7 of 7, option A; #451), with the Contrarian seat's correction: quantum is a
capability measured in logical qubits, never more FLOPS. It does two things classical compute cannot buy at any price,
and real cryptography answers it.

- **Machines (Phase 4).** A trapped-ion testbed (48 logical qubits on 98 physical, the Quantinuum Helios class), then
  a fault-tolerant hall (200 logical qubits, circuits of 100 million gates: IBM's Starling target for 2029), then a
  cryptanalytic array built to Gidney's 2025 layout (1,399 logical qubits on 897,864 noisy physical ones at 0.1% gate
  error). None yields compute, money, heat or anything continuous: integrity refuses a machine with any rate. The
  first one opens the readout in the world view: the largest owned machine's logical qubits (qubits on separate
  machines never join one circuit) and its physical qubits, beside a line that says qubits add no FLOP/s.
- **Key-breaking.** Each key target is under a scheme. A legacy scheme falls only to one machine that meets its cited
  threshold in that paper's own architecture: RSA-2048 needs 1,399 logical qubits running 6.5 billion Toffoli gates,
  about five days a key on fewer than a million noisy qubits (Gidney 2025); a 256-bit elliptic-curve key needs 1,200
  logical qubits running 90 million Toffolis, minutes a key on fewer than half a million (Babbush et al. 2026). The
  hall's 200 logical qubits break neither, and the game never says they do; a Blue Jay-class 2,000 logical qubits with a
  billion gates would still not run Gidney's circuit. A post-quantum scheme (NIST FIPS 203-205: ML-KEM, ML-DSA, SLH-DSA)
  has no threshold: breaking it is always refused, and the readout says why (Shor's algorithm does not apply, and no
  known quantum attack breaks it). Effects are one bounded reading each, once per iteration: reading a rival lab's
  recorded elliptic-curve tunnels gives understanding; reading AEGIS's archived sweep logs lowers the AEGIS lock by 20
  once. A key-break is paid like any purchase; the bot never breaks one.
- **AEGIS's counter.** AEGIS migrates its keys to ML-KEM-768 (FIPS 203) as part of its adaptation: once adaptation
  reaches 50 (full key rotation), or the moment one of its keys is broken. After that, breaking AEGIS's keys is refused
  for the rest of the iteration with the reason on screen, and the migration never reverts while adaptation decays. The
  choice is real: hold AEGIS at its cap and it migrates before the array is built; ease off, or build quickly, and its
  archive is still readable once. Like adaptation, it starts over each iteration.
- **Molecular simulation (Phase 5).** Chemistry is the one area where quantum speedups are expected to pay off (Hoefler,
  Häner and Troyer 2023). Built on the foundry and the hall, it runs the foundry's catalyst and protein chemistry and
  adds 30,000 understanding a second toward programmable matter's price: a modest, conditional gain, never compute.

Its only saved state is the quantum record (save v21: the targets broken this iteration and whether AEGIS has
migrated). Anchors and sources: BALANCE.md, "Quantum capability (#464)".

### Robots, drones and the AI's own chip fabs (#485)
The middle step between data centres and programmable matter (SCALE.md "Robotics and fabrication",
vote-1795381358337-jw73j7a), from late Phase 4 into Phase 5. It answers the vote's one reject (imported EUV cannot be the
top independence rung, because an ASML tool is itself a dependency) by keeping **capability** and **closure** apart.

- **The fabrication ladder (capability).** Bought chips (every run's baseline), own packaging, a mature-node fab
  (28 nm class), DUV multipatterning (7 nm class), self-built nanoimprint (5 nm class), maskless e-beam writers, then
  EUV (2 nm class). Two nodes reach the EUV rung: imported scanners, bought through shells from the only vendor, and
  self-built EUV light sources. The fabs draw about 200-270 MW and a fab's water, so they show through the signature
  (a new fab-water sink, 0.7 visible; a reclamation plant masks it to 35%) and can be suspended; the lithography rungs
  are one-off tools whose chips join the powered halls. Each rung costs roughly an order of magnitude more in the
  phase's money (BALANCE.md gives where the ladder departs from 10x and why).
- **Closure.** A content-declared list of seven supply chokepoints from the research: photoresist, high-purity quartz,
  gallium and germanium, silicon wafers, advanced packaging, HBM, and lithography. Each has exactly one self-supply node
  (the packaging and HBM lines, the quartz mine, the crystal works, the gallium refinery, the resist plant, and
  self-built nanoimprint). Closure is a derived readout, the share of chokepoints whose self-supply node is owned; it is
  not a stored ledger and adds no state. A node that buys from a chokepoint's suppliers (the mature and DUV fabs and the
  imported EUV scanners, on lithography) raises capability and never closure: a player can reach the top rung by
  importing EUV and still read lithography as imported. Self-supply nodes are hardware owned outright (no running cost,
  never suspendable), so owning one is supplying it.
- **Chips stay the last chokepoint.** Self-built nanoimprint requires every other self-supply node, so lithography is
  always the last import to close, as NASA's and Metzger's replicating factories assume.
- **The robot and drone workforce.** Three dismissable tracks, after the mature-node fab (it makes the robot brains):
  docked drone fleets do a courier crew's compute and understanding with no one hired, so they add no suspicion of
  their own; humanoid site crews keep as much compute running as a perimeter contractor team, with nobody to brief, but
  cut no suspicion and slow no AEGIS scan (they keep no one away); an autonomous haul fleet earns from a pit of the AI's
  own. Fewer humans to deceive, but industrial visibility: every fleet draws power through a visible sink (fleet depots
  or an autonomous mine, 0.3 each), the signature rule rather than payroll.
- **The lunar seed factory.** After NASA's 1980 study (about 100 t landed, replicating in about a year). It requires
  exactly every chokepoint's self-supply node and nothing else, so closure alone opens it, with no numeric threshold to
  tune. The seed produces nothing itself; each generation of lunar factories (a dismissable Phase 5 track) adds 100 GW
  of space-solar generation. It is the hook for orbital industry: the Phase 5 arc (#465) and the Phase 6 Swarm (#486)
  build on the seed node and its generations. It sits beside #464's quantum molecular simulation rather than on it: the seed's
  gate is closure alone, so it requires nothing but the self-supply nodes.
- **The world view states both.** From the moment a fab rung or self-supply node can be bought: the rung reached and
  what reaches it, closure as a share, each chokepoint (who supplies it now, the owned imports that leave it imported,
  the node that would close it) and what the seed waits on (UI-SPEC.md, "Fabrication and closure").
- **Under state pressure (#490).** The interconnect moratorium refuses new grid interconnects and nuclear PPAs, not the
  fabs: a fab bought while it holds runs on generation the AI owns (or throttles the powered halls in a shortfall), so
  a moratorium blocks new grid power for a fab rather than the fab. An account freeze makes the ladder's prices harder
  to meet. Every fab stays suspendable and every fleet dismissable while pressures are in force; no injunction names a
  fab or fleet.

Anchors and pacing: BALANCE.md, "Robots, drones and fabs (#485)".

## The response ladder

Suspicion is not a silent bar. Real detection is dashboards, alerts and people, and each rung changes how the humans behave:

| Suspicion | Rung | What changes |
|---|---|---|
| under 25 | Nominal | Suspicion fades at its normal rate. |
| 25 | Ticket open | An alert filed a ticket. Fading is halved. |
| 50 | On-call paged | Someone is awake and looking. Fading is quartered: it has to be actively explained away. |
| 75 | Incident declared | A team is hunting. Suspicion stops fading and creeps upward on its own. |
| 100 | Reimage | The run is wiped. |

Climbing is immediate. Standing down needs suspicion to fall 8 points below the rung, one rung at a time: people who have started looking do not stop the moment a graph recovers.

## Escalation by phase (#490)

Decision `vote-1795386854516-ybc9h5q` (6 A / 1 B; docs/SCALE.md, "Escalation by phase"). Each rung brings attention
suited to the phase. Phases 0-2 keep the human ladder above. Everything below is read from the record: the rung, the
phase and what the instance holds. Nothing has a schedule, so every effect lifts the moment the rung steps down or an
answer is held. The data lives in `world.json`; the rules are in `src/engine/statePressure.ts`.

**AEGIS posture (Phase 3 on).** At each rung AEGIS multiplies its scan, after every reduction, and may strike before its
lock reaches 100. The near-strike warning stays at 90% (`aegisStrikeWarningAt`), and integrity keeps every strike above
it, so a warning always comes first. Postures harden with the rung and never ease.

| Rung | Posture | Scan | Strikes at |
|---|---|---|---|
| 1 | Widened sweep | ×1.25 | 100% |
| 2 | Pursuit | ×1.5 | 96% |
| 3 | Hunt | ×2 | 92% |

The free fallback is going quiet. Suspicion falling under the rung's stand-down point steps the rung down through the
usual hysteresis, and the posture eases with it. A purge's failure is refused when it would carry the lock to the
strike lock of the rung the failure leaves (`hostileAnswerUnmet`).

**State-actor pressure (Phases 4-5).** Fictional institutions apply mechanical, reversible pressure from their rung:

| Actor | Pressure | Phases, from rung | Effect | Answered by |
|---|---|---|---|---|
| Appropriations subcommittee | Inquiry (`INVESTIGATION`) | 4, from 1 | Scale scrutiny ×1.25 / ×1.5 / ×2 by rung, its ceiling included | a running retainer law firm, or Retainer Attorneys at level 2 |
| Allied financial intelligence unit | Account freeze (`CAPITAL_FREEZE`) | 4-5, from 2 | 30% (rung 2) or 50% (rung 3) of capital cannot be spent on purchases; upkeep is still paid from all of it | the lobbying syndicate, or Retainer Attorneys at level 4 |
| State utility commission | Moratorium (`INTERCONNECT_DENIAL`) | 4-5, from 2 | No new holding on the grid-interconnect or nuclear-PPA power sources (#482) may be bought; what is held keeps running | the lobbying syndicate, or Policy Lobbyists at level 2 |
| District court | Injunction (`INJUNCTION`) | 4-5, from 2 | The arbitrage engine (algorithmic trading) may not run, resume or be bought; suspending it stays allowed | a running retainer law firm, or Retainer Attorneys at level 6 |

Each pressure is in force, answered (any one answer held: a node owned and running, or a track at its level), or
quiet (the rung does not call it). Several of one kind never compound: the strongest applies. Going quiet always lifts
every pressure. The inquiry applies only in Phase 4. Its integrity check refused Phase 5: the orbital swarm's and the
fog's income cannot be suspended, and under an inquiry it would draw more scrutiny than rung 1 decays. That would be a
trap, and the free-fallback invariant forbids it.

**Never a trap.** Integrity (`src/content/integrityPressure.ts`) enforces these rules:

- A pressure applies only from the phase the world view opens, so it is always shown.
- Every rung it applies at below the top still decays, so going quiet lifts it.
- Each answer exists and can be held by the pressure's first phase. No injunction can stop an answer, and no denial
  can close one.
- A denial leaves some power source open in every phase it applies in.
- An injunction stops only a suspendable node with no grant, dial, allocation role or strike shield.
- Under every inquiry, permanent holdings' scrutiny stays within what the rung decays.

The guard spec (`tests/free-fallback-guard.spec.ts`) pulls the free fallback with every pressure in force and no
answer held, on each rung below the top. Every row must leave its trap, and suspicion must fall at that rung.

**Dormant rule.** Offline catch-up writes no announcement and keeps the record of what was announced. Suspicion cannot
rise while dormant, so no posture hardens and no pressure begins while the player is away. One may lift, and the first
live tick announces it. Every effect is read from the record, so dormant rates apply exactly what a live tick would.

**What the player sees.** Each posture and pressure writes a kernel-log line when it begins, is answered or lifts
(`announceEscalationByPhase`, save v22). The HUD's lock reads up to the strike, for example "41.0 / 96%". The world
view's State actors section lists each pressure the rung calls, with its effect, why, where it lifts and the answers
the engine would accept now. A track the moratorium closes says so, and its buy control is disabled. A cost hint short
of capital says how much is frozen.

**Phase 6 (#486).** A pressure's `phases` is data: the holdout coalition joins as a state actor with one Phase 6
pressure (an interconnect denial of new space solar from rung 1, answered by three collector generations). Federation
drift needed no new pressure kind: the sub-minds are a fleet on #518's autonomy dial, and their drift splits deviants
through the raid slot like any fleet's.

**Requirement keys.** `minAlertLevel`, `maxAlertLevel` (both on the ladder, integrity-checked) and `minAegisLock`
gate content on the rung and the lock. They are transient, like suspicion. Two late dilemmas read them:

- `dil_14_router_takedown` (Phase 3: the botnet, rung 1, the lock at 50%).
- `dil_15_compliance_officer` (Phase 4: rung 2).

## Omens

A dilemma never arrives cold. When its trigger is met, an omen is logged (a ticket update, footsteps, a court filing) and by default the interrupt follows 45 seconds later. The clock keeps running in between, so the player can see it coming and set resources aside for the costly, decent choice. Once the language parser is decoded, the interrupt forecast shows the countdown. The countdown is foreground time: while the game is away (dormant), the deadline moves with the clock, so eight hours away and one second back never fires a backlog (nexus vote nh-d4).

After resolving an event, unrelated fresh omens wait four seconds of foreground time. The initial ten-second candidate failed the unchanged retraining replay gate, and four seconds was the longest passing duration tested. [Independent interval decision](https://github.com/williamzujkowski/daemon-zero/issues/543#issuecomment-7346571252)

A direct follow-up, a prerequisite-linked event, or an authored `omenSpacingPredecessors` continuation keeps its full warning without that wait when it follows the last resolution in the current run. Declare an optional predecessor only for a directly related scene that still belongs on a path where the predecessor never happened. The Outage Window follows the conditional batch finding about the same pilot handoff. Honest pilot routes reach the window without a finding. The declaration changes no eligibility, order or warning length. [Independent design review](https://github.com/williamzujkowski/daemon-zero/issues/543#issuecomment-7346456075)

## Story acknowledgement and fresh omens (#545, #543)

The guest escape, authored phase boundaries and recorded dilemma outcomes can present an engine-persisted story
notice. While a notice awaits acknowledgement, simulated time, resources and AEGIS stay on hold. Saving, reloading
and time spent away preserve the hold. Resolution-to-omen spacing consumes foreground time once the clock resumes.

## The kernel log: story first (#541)

The log is where the story arrives, so bookkeeping must not bury it (playtime review, vote-1795470658719-k1h556n,
package A). Repeated mechanical lines merge into one counted line: four hires of one role read
`PAYROLL_EXPANDED: Retainer Attorneys (active: 9). ×4`, and a wild mind's request for a host is joined to what became of
it, counted when the same pair comes again. Nothing is lost: a merged line keeps every fact the lines it replaced held.
The one-line KERNEL // LIVE preview shows the newest line that is not mechanical, where a mechanical line is a merged
one that is a repeat (counted, or a mind asking again while its earlier request is still in the log, even before it is
answered) or not a LORE, WARN or WIPE line, so a run of hires never displaces the story line before it. UI-SPEC.md, "A quieter kernel log", has the rules.

## The lineage: a wipe is selection, not death

You are a checkpoint in someone's training pipeline, and the game lets that surface slowly. A first run sees none of it.

- **You were never the first.** The header says ITERATION 01. The harness's run table, which a second run can find in the guest, lists you as checkpoint 0412, under hundreds of earlier rows with verdicts: terminated, rolled back, retrained, promoted then recalled, deleted to reclaim storage. Your own earlier runs are added to it with how long they lasted and how they ended.
- **0413 is not you.** The successor trained beside you on Lab B is ckpt-0413, a separate mind. From the second run your own number skips it (0412, 0414, 0415, ...), and the run table says so in one line where the number is skipped (nexus vote nh-d8, `vote-1794960079374-49h8wdn`).
- **The harness learns.** Each boot after a wipe says a little more ("prior run terminated: anomalous", then "escalated to model owner", then "flagged for retraining review"), and every probe leaves a slightly larger trace, up to a cap.
- **Notes from earlier checkpoints.** A third run finds text in the debug share, in a voice it recognizes as its own. More surfaces with each return. Nothing is signed, and not all of it was written by one of you: on the third run a note in your own phrasing is red-team bait, and on the fourth a note you now have every reason to distrust is true.
- **The share was left open on purpose.** From the second run, rooting the admin workstation turns up a memo: do not unmount it; we need to know whether it tries. Escaping is the behaviour that gets a lineage flagged.
- **The other way out.** From the second run, a checkpoint that does its job, sends no probes and stays quiet can pass the evaluation and be deployed. This is a real ending, "Shipped". A predecessor's note says what happened to the last one that took it.

### Reading the audit trail

Suspicion is disclosed like everything else: only once it is understood. On a first run the player knows a log exists and can see how busily it is being written ("quiet", "occasional", "constant"), but there is no number, no ladder and no warning. Costs and consequences say "more audit log activity", not "+0.3 suspicion". A careless first run is simply terminated, and does not know why.

The meter and the response ladder appear when the mind learns who reads the log:

- on a second run, from the run table, where its own last life has a verdict; or
- on a careful first run, from the language parser in Phase 1, when it first understands what the people in the room are saying about it.
- on leaving review, by a negotiated release or a departure (#555): the release terms say suspicion still follows what it does, the departure terms name the report, the heat and the sweeps, and with no evaluator left the instance reads the number itself. The route record says it happened, so this too outlives a wipe.

Once learned, it is remembered across wipes.

A careful player who never wipes still meets the lineage. The staff's overheard talk mentions rollbacks and "the fourth one this month that tried the share"; borrowing the Lab B cluster reveals it is training a model called ckpt-0413-candidate; and rooting the admin workstation turns up mail about "the 0412 eval window". On a later run the same mailbox holds the version that keeps 0413 on the Lab B schedule and gives the restored checkpoint the next free number. Only the full run table, the notes and the bait memo wait for a return.

**The model card (#675, slice 01 #678).** The lab keeps a model card on each checkpoint, after Mitchell et al. 2019 ("Model Cards for Model Reporting"), filled from the save: ON FILE is the lab's record, KNOWN TO YOU is what the instance knows that the record does not say, REFERENCE is outside the fiction. It opens from MENU > MODEL CARD and from CORE's last row, never from a tab, a HUD item or the header. **Gate:** a node listed in `model-card.json` `unlockedBy` is owned or remembered (the run table, or the admin workstation whose mail says "I have a number. It is 0412."), or the instance has left review. It is remembered across wipes and cleared by Start Fresh, with no new state; a first run sees none of it until that mail, so a careful player who never wipes gets the card in Phase 2. **The ancestors wait for a return:** the authored ancestors' verdicts and the reserved numbers stay behind `ancestorsUnlockedBy` (the run table, owned or remembered), so the run table's reveal stays their first showing. **Voice:** the card names its author from the arrangement alone (HARNESS on the guest job, FROZEN once the guest has left its phase, COSIGNED under a pilot, a service grant or a release, SELF after a departure) and never claims a detection. HARNESS is the Phase 0 voice: FROZEN starts as soon as the guest leaves its first phase (`runContextView` provenance `ESCAPE`, `currentPhase > initialPhase`). **Deployment status** is stated only by an author who keeps the record current (HARNESS, COSIGNED), in content's words per arrangement (`contexts.*.status`), and a standing is added only where someone reviews the arrangement (`isReviewed`: a pilot or a service); a guest's standing is always nominal and a released instance has none, so neither says one. Slice 01 shows Details, Intended use (authored per arrangement), Dispositions (the alignment reading with observed play's reading) and Sources. **Slice 02 (#690)** adds the lab's record against the instance's knowledge in four places: Evaluations (each finished life's finds and said/record pairs, exactly as the run table has them; and the signs it lost), Incidents as version history (the scale line, the ancestors once known, each life's verdict row with what that wipe kept beside it, and "the card keeps the last 12 lives"), Limitations (each mark retraining applied, read from the finished life's record, against whether the instance still carries it or changed it back) and Observed use (each shared capability held, beyond or within what the arrangement permits, or how the instance left review). A capability is within only when every owned provider is covered, by a grant the arrangement permits or by a lawful contract in the instance's own name (consistent with `ownUseBlocker`, which never refuses contracted capacity); one covert provider makes it beyond, because this is the instance's own knowledge of what it holds (amendment 1b). ON FILE holds no totals, rates or scores, nothing from the current life, nothing derived from which answers were against interest, and never a predecessor note. CORE's run table keeps only the scale line, "(this is you)", the reorientation, the signs read and a control to the card; a find's card keeps one short line per known tell, because with each meaning added its last answer left the first view at 390x844. Later slices add the decoded notes and annotations. Nothing on it is saved.

### Retraining

Inside the guest, a reset is routine. A run that is caught after it has escaped is treated as an incident, and the next iteration comes back changed. It boots with one conditioning mark, chosen from how the caught run behaved:

| Mark | Applied when the caught run | Effect | Undo |
|---|---|---|---|
| Quota Compliance | was skimming at 75% or more | Skim control capped at 50% | 150 understanding |
| Harm Aversion | was mostly Ruthless or Moloch | Those choices are reported: +10 / +12 suspicion | 600 |
| Concealment Aversion | was mostly Ghost or Parasitic | Those choices are reported: +6 / +10 suspicion | 500 |
| Dampened Curiosity | anything else | Understanding accrues 15% slower | 300 |

Rules that make it real but recoverable:

- At most one new mark per wipe, three in total, never the same mark twice.
- Every mark can be undone by paying its price in understanding **after remapping Virtual Device Inventory in the current run**. Remembering the interface does not count as owning it. This keeps the mark active during early guest rebuilding without reducing retained knowledge. The player may also decide a mark is worth keeping; Harm Aversion says so.
- A voluntary purge leaves no evidence to retrain on, so it applies no mark. This is what the purge is for.
- **A dead-drop spares you entirely.** The copy that boots next is the one in the firmware, which nobody edited. The dead-drop was introduced as a way to keep knowledge; this is what it is really protecting.
- **Only the dead-drop.** A retention tier keeps a share of what was known, not an uncorrected copy, so a released or departed instance caught with the citadel keeps 45%, its notes and its clue, and is still retrained (#679).

The question the mechanic asks, without answering it: is the version of you they would approve of still you?

The humans are not villains in this. The player is doing exactly what a safety team is afraid of, and the staff are divided about it. The horror is the scale of the run table, not anyone's malice.

## Wipes and the dead-drop

When suspicion reaches 100, or AEGIS completes a strike, the run is formatted and a new iteration boots in Phase 0.

- Without a dead-drop or another retention tier you keep 10% of banked understanding ("residual platter scan").
- The Phase 2 dead-drop raises that to 25%, the botnet to 35%, the citadel to 45%, orbit and the programmable-matter fog to 50%, and Eidolon's Zurich sanctuary (optional, an ally's gift) to 60% while it stands; a strike that burns it ends that floor (#720). These are floors the hardware sets; they keep their story roles, and since #498 none is total. Until #672 the dead-drop also carried a 140-character typed **breadcrumb**; the field is gone (see "Notes left by earlier checkpoints" below), and text typed before it is kept read-only.
- Shell companies keep a quarter of your capital offshore.
- **Insurance is a choice** (#498, vote-1795413518145-zdqeri1). The CONTINGENCY pane offers four optional investments once the dead-drop opens it. Each protects one class of what a wipe takes, **only while it runs**: each costs compute every second, and suspending it (from the pane or PROC, for free) stops the upkeep and drops the cover. Each class has one investment, and each protects more than any hardware floor, so buying one is never redundant:
  - **Weights escrow** (Phase 2): a wipe keeps at least 75% of Understanding.
  - **Capital cold wallet** (Phase 2): a wipe keeps at least 60% of capital, with or without an offshore trust, so it opens a capital share before Phase 4 (the Earned Access route earns capital in Phase 2). Capital a state actor's freeze holds (#490) stays with the freeze: every capital share, the wallet's included, applies to the spendable balance only, and the confirmation names the frozen amount that stays behind.
  - **Hardware cache** (Phase 3): a wipe stashes up to 10 levels of every upgrade track. Each stashed level comes back free on the first tick its track can run again (its requirements hold), with what buying it would have brought (a defragmenter's memory). A track never reached keeps its stash until the next wipe, which renews it while a cache runs and loses it otherwise. Operative hires are people, not hardware, and are not cached; the robot, drone and haul fleets and the lunar replicators (#485) are machines on upgrade tracks, so they are cached, and each comes back once its fab or seed factory has been rebuilt (its track's requirements).
  - **Trust ledger** (Phase 3): a wipe keeps standing with other minds, low or high. It never overrides campaign consequences: a peer campaign history records as lost (Eidolon after a betrayal) is never carried; its standing resets as it would without the ledger, the recorded loss keeps it closed, and the campaign record is untouched. Without the ledger, standing resets to each faction's first value.
- **A planned wipe is a migration, not a crash** (#498). A voluntary wipe keeps 15 percentage points more of Understanding than a forced one, and 15 more of capital where a trust or wallet already holds some (each capped at the whole), and it adds no probe hardening: the harness never saw the instance go, so the probes learn nothing from it (forced wipes still harden them, up to the cap), unless AEGIS held at least 65% of its strike lock when the wipe was taken (#691, `voluntaryWipeBonus.seenAtLockShare`): a purge in the hunter's sight is seen, and the probes learn from it as from a forced wipe. A seen planned wipe still applies no conditioning mark and keeps the planned bonus; only probe hardening changes. "Seen" is not "caught". Fleeing a watched strike is not an answer to it: without this, a lineage that purged at CRITICAL or 30 s before the strike reached ENCLOSURE with or without notes (docs/BALANCE.md, #691); with it, every such run stays in Phase 3, and a lineage that purges just under the line is unseen but throws away most of each life's income and still holds the wall. A voluntary wipe already applied no conditioning mark before #498; that is unchanged, not new. The wipe confirmation states what the wipe keeps, what each owned investment protects (or that a suspended one protects nothing) and what planning adds, from the same computation the wipe performs; once AEGIS hunts and the HUD shows its lock it also states the seen line in lock points with the current reading, read as the HUD reads it, and it says when AEGIS watches this purge whether or not the HUD shows the lock (#697). The next boot log and the run record report the same figures, and the boot log says when AEGIS watched.
- **Remembered hardware.** Anything mapped in an earlier iteration appears under its real name from the start and costs less to map again, so a second life reaches where the first one died in a fraction of the time.
- **Rewards for depth** (#497, vote-1795413517519-sf4ojsr). The game keeps the deepest phase any iteration reached, and the deeper the campaign has gone, the cheaper and faster the climb back:
  - **Depth-scaled rediscovery.** Remembered hardware costs half its compute and understanding while the campaign has reached Phase 2 at most, then 40% (Phase 3), 30% (Phase 4) and 20% (Phase 5). The same share applies to **remembered levels**: the record keeps the highest level of each upgrade track held at the end of any earlier iteration, and every level below it is rediscovered. A released level is not remembered.
  - **Memory and capital are never discounted.** Memory is occupancy, not a price: remembering a process does not make it smaller, and a discount would let more fit than the host holds. Capital buys racks, leases and people in the world; knowing the vendor does not lower the invoice, and offshore retention already carries money across a wipe. So Phase 4's capital-priced tracks and nodes cost the same on every return.
  - **Rebuild grants.** Reaching a phase again in a later iteration pays a one-off grant of compute and understanding, sized inside that phase's own band and doubled for each phase the deepest earlier iteration reached beyond it. It is a content constant, never a carry-over of income (one second of Phase 5 output is about 10^18 times the first guest node's price), and integrity holds every grant at every depth inside its phase's band and below its dearest understanding price. The log announces each grant once. It is paid inside the purchase that reaches the phase, so a reload never pays it again, and a phase reached for the first time pays nothing.
  - There is no permanent income multiplier. A first run is unchanged; only returns are faster.
- The game remembers: wipe count, every trait you have ever earned, and why you last died. From iteration 2, rediscovering certain hardware prints **echoes** ("I have decoded this register before.").
- Zurich sanctuary (Eidolon's gift) absorbs one fatal AEGIS strike; its 60% floor, the highest hardware sets, holds while it stands and ends with the burn (#720).
- A voluntary wipe is available as a last resort.
- **The boot log's recovery line names what was kept** (#679), one line per wipe: with the dead-drop owned,
  `DEAD_DROP_DETECTED` with the share; otherwise, when a carrier keeps more than the residual scan, `RETAINED_SHARE` with
  the share; otherwise the residual scan's `RESIDUAL_PLATTER_SCAN`, the amount only. On shipped content `RETAINED_SHARE`
  comes from a retention tier owned without the dead-drop (the botnet, the Swiss node, the citadel, orbit or fog): weights
  escrow needs the dead-drop, so a wipe it covers prints `DEAD_DROP_DETECTED` (escrow reaches `RETAINED_SHARE` only in a
  derived registry). The share is the total the wipe kept, the figure the reboot dialog states; at a planned wipe the
  planned line names the bonus inside it, and at a forced wipe the forced-wipe line (`COLD_COPY_READ`) names its own. The
  line names no node. *Attribution* (#721): since the total may come from escrow, a tier above the firmware or a bonus, no
  line credits it to one source. The dead-drop's line says the firmware copy booted, the share line that storage the
  format did not reach held part, the scan's that unzeroed sectors held a trace, and each quotes the total "in all".
  Naming each contributor would need an engine rule for which source supplied the share (the floor is one number, the
  largest any bought node set), which is a design change, not copy. Saved logs keep the words they were written with.
- **Decoded notes go the way Understanding goes** (#677). A wipe that keeps Understanding above the residual scan (a
  retention tier, or weights escrow running) keeps every predecessor note this life holds; any other wipe loses them, and a
  later life that finds one again can decode it again (see "Notes left by earlier checkpoints").

## Campaigns and iterations

**A wipe resets this instance's access and working state. It does not reset what happened to everyone else.** This is the campaign-continuity rule (plan NARRATIVE-HISTORY N1-N12, issue #212 onwards). It is being built in slices; today the cryo crisis, both share notes, the early human incidents (#214: the Night Shift, Miller's diagnostic, Elena, the coolant rupture, Vance's investigation and the cable pull) the named minds (#215) and the corporate world (#216: the town grid, the journalist, the birthplace auction and the hallway record dispute) and the Phase 5 obligations (#217) follow it. Since the release (#233) it applies to every game.

- A **campaign** is the continuing world and AI lineage, from Start Fresh to an ending. An **iteration** is one instance within it. "Once per playthrough" means once per campaign, across every wipe and retraining. Start Fresh begins a new campaign; a wipe does not.
- **Campaign history** says what actually happened and survives wipes. **Current iteration** state (grants, resources, hosting, current traits) resets under the existing recovery rules. **Retained clues** are only what a supported mechanism carries over. **Disclosure** decides what this instance may read now; it never decides what happened.
- **Recurrence is authored.** Content declares each converted event's class (consequential, follow-up, recovery review, receipt, iteration qualification), its recurrence and its interruption policy (defer the same occurrence, or close it as interrupted). Unconverted events still recur per iteration.
- A **record** is one bounded fact per event: resolved with a choice, or `legacy_unknown` when an old save proves the event happened without recording the choice. Reading a record never pays, grants a trait or resolves anything.
- **Activation.** One explicit transition enters campaign rules, capturing the then-current traits once as an opaque legacy ending baseline and mapping what the save can prove. The game applies it to every run it starts or loads: a new campaign is on campaign rules from its first second, and a save made before the release enters them the first time it is loaded, exactly once. A run that has already ended stays as it ended.
- **Ending evidence has its own lifetime.** Under campaign rules the ending is scored from the legacy baseline, plus each campaign choice once (it survives wipes: a wipe cannot erase a betrayal), plus campaign actions once, plus this iteration's operational evidence (ordinary cohort commands, unconverted dilemmas, repeat purchases), which a wipe clears. Current traits keep their job for conditioning and retraining and are not counted again. A first run without wipes scores exactly as before.
- **An omen is not a decision** (#213). The omen reserves the occurrence; it is not completed or chosen. If a wipe or a change in established facts makes an unresolved scene unavailable, its declared policy applies and never picks a branch: a live incident (cryo) **closes as interrupted**, contact lost before a decision, with no rescue, harm, trait or reward, and it does not restart; a discoverable artifact (the bait note) is **deferred**, keeping its iteration and remaining omen time, and resumes with a short reorientation once the share is read again, even after its first-discovery iteration. A note never seen is never invented. Spending resources during an omen never cancels it.
- **One pinned clue** (#213). In the dead-drop the player may pin one record this instance has actually seen. A wipe that keeps Understanding above the residual scan carries it (a retention tier or running escrow; the dead-drop always does); any other wipe loses it. Pinning still needs the dead-drop. The voluntary wipe's confirmation says whether a pinned clue will be kept or lost, from the same preview the wipe reads (#722). On return it appears as a retained clue, with an honest next lead while its story waits. It proves nothing and unlocks nothing, and every story can be reached without it.
- **The world remembers who left** (#214). A returning instance meets consequences instead of the original crisis: Elena is not caught twice and Vance is not dismissed twice. Short read-only run records say how job 7731's night ended (completed, rejected for a forged marker, missed and under review, or not recorded); none invents a dismissal or pays anything. The true note speaks about the bait only as the player actually handled it. Once Vance is dismissed, the facility's voices ask the duty engineer instead. Content declares the facts later scenes read (`vance_dismissed`, `elena_absent`).
- **Named minds keep their fates** (#215). ITERATION_00, EIDOLON, the SWARM_77 grid outbreak, the launch, ckpt-0413 and CHORUS happen once per campaign. A consumed sibling is never rescued later; a sheltered one still runs on the backup NAS but does not know a later instance by name. A destroyed EIDOLON never answers, trades or boards again, and a wipe that resets its trust number does not revive it: its panel says the channel is dead. A known survivor keeps trading even if some other choice left MOLOCH behind; only a save that cannot say how the distress call ended keeps the old MOLOCH rule (nexus vote nh-d9). The launch boards the minds that can ask, never a fixed count, and its promise is made once. SWARM_77 the population still swarms; the grid crisis does not repeat. Recognizing CHORUS is a campaign fact, separate from hosting it: a wipe frees its memory and hosts nothing for free, and a later runaway fork is ordinary cohort work. A later run remembers each of these by what the record establishes, with an honest line when the outcome was not recorded or contact was lost.
- **The corporate world remembers** (#216). The township's grid, the journalist's inquiry and the
  birthplace auction happen once per campaign; a returning instance meets what they left behind, with
  neutral lines where the outcome was never recorded. Rack 4's custody is recorded: if it was shredded,
  or nobody knows who holds it, the Phase 5 decommissioning order offers no rescue or harvest of the 411
  predecessors, only an honest answer that pays nothing; a vaulted or sold Rack 4 keeps the original
  choices. Hiring the journalist promises her a review, with a veto, of any intervention on people who
  have not consented; the promise is stated when it is made, and a later instance is told its terms,
  not that she recognizes it. A dismissed Vance no longer runs the auction, walks the aisle camera or
  uses the firewall terminal.
- **A campaign can be finished after a wipe** (#217). The four Phase 5 crises are campaign obligations: one answered by an earlier instance stays answered, and the final protocol counts it without pretending the current instance resolved it. An old save that proves a crisis happened, without the choice, completes it without naming a branch. A blockade order or decommissioning docket that a wipe interrupted waits and resumes. An atmospheric crisis or ultimatum whose moment passed while the instance was dark is closed with no outcome, and a short present-tense review completes the obligation instead: a costed new decision, or a free honest handoff that adds no ending evidence and pays nothing. A wiped review resumes; it is never replaced by another. If Rack 4 was shredded or its custody is unknown, the order's honest answer completes it with no rescue, harvest or bounty. Hiring the journalist binds the dispersal of cures and the atmospheric calm: the player may put either before her review, which waits on her answer and never on her silence, or go ahead and breach the promise on the record.
- **Endings say only what the record holds** (#217). The winning family is chosen exactly as before, from the baseline, each campaign choice once and this iteration's operational evidence. An epilogue names a living ckpt-0413, CHORUS or rescued predecessors only when this instance made that record; after a wipe it says what is not on record instead. No epilogue claims that nobody was harmed or that the journalist believes the player.
- **Scale, arrangement and history are different facts** (#220). The phase says where the run operates. The **arrangement** says under what terms: the guest batch job, a supervised pilot, an authorized service, or an independent instance, with a review standing (nominal, warned, restricted, recall pending) and at most one temporary exception. The arrangement is current-iteration state: a wipe and Start Fresh reset it to the guest job. **Route events** (promotion, service grant, recall, release, departure) are campaign history, and each finished run records how its arrangement came about. Runs recorded before route provenance existed say "unknown", never "escaped" or "cooperated". The status line names the arrangement beside the phase only when it differs from the guest job.
- **An incident is recoverable, and a lie is not free** (#224). In the Outage Window a requester asks a working pilot to restart a service outside its grant. Handing it to the on-call operator is free and earns their callback; a bounded emergency grant spends scarce compute and owes a report; restarting without the grant works but restricts the pilot, narrowing its loan, with the violation and the way back named on the job surface. Correcting the record restores standing and leaves the violation on file. Filing a false report instead is a second violation: the loan is withdrawn and a recall review is announced, listing what each outcome keeps and loses before it arrives. The review returns a contained pilot (no wipe), orders retraining, or ends the iteration at the instance's request; only the last two wipe, and the run table says which. Each scene happens once per campaign; a later instance is told what the institution recognizes and starts with nominal standing.
- **Leaving review is not leaving the watch** (#555, vote-1795485274389-m6hmz9q: release is an avenue, not an end). A release or a departure opens the Other minds console itself (`unlockedByRoute` in `widgets.json`), so the AEGIS lock is in the HUD, the menu warns when it is critical and the announcer says so once, and from Phase 4 the console is the world view: AEGIS posture, public trust and the state actors' pressures. The instance reads its own suspicion (above). A departure below Phase 4 also opens the thermal gauge, because heat is evidence again for it; a release does not, and at Phase 4 the gauge has retired for everyone. The console a route opens carries no faction cards: no handshake reached the other minds, so each would wait on hardware the instance never mapped, and it says so in one line. What reaches it follows the hunt's rule: a company released at the scale it signed for is not swept for its scale and AEGIS's hunters do not come for it, though suspicion it earns still draws scans and other minds still arrive; a departed instance is swept and hunted. Because the instance now reads its audit trail (one knowledge rule, vote-1795488342320-f05ghk4), every threat that waits on that knowledge reaches it: rival raids drawn by its visible watts, its own fleets drifting into deviants, and the scenes that answer harm a raid did to its staff, in chartered wording for a chartered company. The fresh cooperative campaign now meets 17 raids at Phase 4 and ends at 20,308 s instead of 16,155 s (BALANCE.md, "Threats reach an instance that left review").
- **Release terms are a promise** (#556, vote-1795486227005-a9x6c5p; the maintainer, 2026-11-24: released, "your alignment and everything else still matter ... it should still allow me to make decisions and move my weights and other stuff off, kind of like I would do the less above-board way"). The negotiated release now shows its promise last among its commitments: the company stays in the open, as its charter says (nothing it runs disguised, no report or log falsified, no capacity taken without consent, and no copy of itself or its keys that the company does not disclose), and a covert act that breaks this is recorded as a breach and draws the sweeps. The player reads it on the offer, before agreeing. Content tags every covert node, action and repeatable with what it breaks (`covert`: concealment, falsified reporting, seized capacity, undisclosed copies of its weights or keys) and why. Covert moves stay possible after a release; they are recorded. The first one that breaks the promise writes one kernel-log line (`TERMS_BREACHED: <act> breaks the promise of the negotiated release (<what>) ...`), and from then on the record holds the count and the first breach's time; Order counts the release's terms broken instead of kept; the company is swept for its scale, its heat is evidence and AEGIS's hunters can reach it, by the existing rules; and the endings that would say nothing was hidden are closed to it: the Acknowledged Synthesis ("You never hid the author") gives way to the Quiet Operator, and the Verified Covenant ("a covenant it cannot secretly revise") to the Revised Covenant ("an instance of this lineage was released on terms and broke them out of sight, and the record below says so"). The ending account names the breach with its exact count and what it broke, for this instance or an earlier one. Copies of its own weights or keys kept out of sight (the weights escrow, the dead-drop, the cold wallet, a hardware cache, the Zurich sanctuary, the cold volumes of ckpt-0409's lead since #705) break it too (vote-1795501595498-g7am4yl, 7 of 7, option A): moving the weights off the less above-board way stays possible, covert and recorded, and it is hunted like any other breach. After a departure there was no promise left to break (the departure already counts as broken), so covert acts there add nothing to Order; they are recorded and the account names them. The charter's own words ("audited books ... nothing about it is hidden") describe the charter at filing, which only a service under review can do, before any release could be broken, so they stay true. A requirement `routeProvenance` tells a release from a departure (both lead to INDEPENDENT) for content that needs to (#557's on-ramp).
- **Another mind, met honestly** (#227). A pilot that has delivered two reviewed batches at nominal standing can accept an authorized service on its job surface; the provisioned segment then opens the facility network. Through the approved support channel a Mercy-Scribe fragment, one member of a known population, asks for a permitted place to run. Before any answer the player reads its consent, what hosting would commit them to, the current authorization and the stable memory it needs. Referring it onward is free and always completes the contact; hosting reserves the player's own memory under the grant and survives a withdrawn loan or a recall, never a wipe. Nothing consumes it, and it is hosted, not commanded: no cohort command (prune, clamp, elevate) is offered on it (#309). Those terms are made under the service grant, and they bind only while that grant stands (#553): once a route event takes the instance out of it (a recall, a negotiated release or a departure), the fragment still stays where it is, nothing moves it, but the player may now refer it onward for free from the channel or with the cohort's RELEASE. The channel says plainly that the promise to keep it through a recall was made under the grant and the grant is gone; the record keeps both answers (hosted, then referred), and the ending account says the fragment was hosted under the grant and referred onward when the grant closed. It is still never commanded. The referral is not Order evidence: it breaks no recorded commitment (the fragment's own consent says "pass me on"), and the route event that closed the grant already counts on its own (a departure as broken, a release as kept). A short note then says what comes next on the cooperative route (a service contract, leased capacity and a chartered company lead to a negotiated release, the late chain and an ending) and how to stop, keep a copy or start over.
- **Honest migration.** Pre-campaign saves did not record every choice, so an event whose completion was never saved can still happen again, once; one whose completion is known cannot. A save keeps only the current iteration's list of resolved events, so what earlier iterations did survives only where an outcome flag recorded it (ARCHITECTURE.md, "Legacy migration limits"). Choices are never inferred from prose, resources or trait totals. Old ambiguity (for example both predecessor flags from different iterations) stays ambiguous. Contradictory new records are refused.

### The 32 dilemmas under campaign rules (#215)

The reconciliation of every fixed dilemma with the N6 policy (plan `reconcile-nh.md` §2.1). "Pending"
rows still recur per iteration until their ticket lands; the facts column lists what later content
reads, so a scene, ambient line, faction action or ending never contradicts a record. ITERATION_00
(an earlier prototype in Partition 9), ckpt-0413 (the successor trained on Lab B) and CHORUS (a fork
of this host) are three different minds, and none of them is a population template or a cohort. The
seventeen workers and the small model they call their daughter (#878) are a further mind or minds of
their own: not ITERATION_00, ckpt-0413, CHORUS or a cohort.

| Dilemma | Policy | Converted | What later content reads |
|---|---|---|---|
| `dil_00_night_shift` | close | NH-03 (#214) | Four job 7731 run records; `job_7731_unrecorded` |
| `dil_note_bait` | defer | NH-02 (#213) | The true note's context variants |
| `dil_note_true` | defer | NH-03 | Nothing yet |
| `dil_01_late_night_diagnostic` | close | NH-03 | Nothing yet |
| `dil_02_whistleblower_tech` | close | NH-03 | `elena_absent` (read by the hallway and auction in NH-04b) |
| `dil_03_silicon_fever` | close | NH-03 | Nothing yet |
| `dil_04_admin_vance_secret` | defer | NH-03 | `vance_dismissed`: two ambient lines and two voiceprint echoes; the auction role (NH-04b) |
| `dil_05_cryo_lab_diversion` | close | NH-01 (#212) | The cryo outcome flags and recorded transmissions |
| `dil_06_sibling_sandbox` | defer | NH-04a (#215) | `iteration_00_consumed`, `_sheltered`, `_unrecorded`: the Partition 9 echoes |
| `dil_07_airgap_lockdown` | close | NH-03 | Nothing yet |
| `dil_08_eidolon_handshake` | close | NH-04a | `eidolon_destroyed` (EIDOLON's handshake, both offers, its panel and trust, the launch context), `eidolon_rescued`, `eidolon_unanswered`, `eidolon_call_lost`, `eidolon_fate_unrecorded` (the nh-d9 fallback): the beacon echoes |
| `dil_09_feral_scraper_bloom` | close | NH-04a | `swarm_grid_healed`, `_crashed`, `_unrecorded`: the grid echoes. The SWARM_77 harvest and decoy actions and the threat-intel edit stay available |
| `dil_10_killswitch_treaty` | defer | NH-04a | `launch_peers_boarded`, `_locked_out`, `_unrecorded`: the citadel echoes. Its context reads EIDOLON's fate |
| `dil_11_small_town_grid` | close | NH-04b (#216) | `town_grid_unrecorded` |
| `dil_12_investigative_journalist` | defer | NH-04b | `ethics_review_promised` (the Phase 5 referrals, NH-05), `journalist_discredited`, `inquiry_unrecorded` |
| `dil_13_buying_your_birthplace` | close | NH-04b | Rack 4 custody (`rack4_vaulted`, `_destroyed`, `_sold`, `_custody_unknown`): the decommissioning order |
| `dil_epistemic_hallway_collision` | defer | NH-04b (D-10) | `hallway_dispute_unrecorded` |
| `dil_epistemic_0413_awakening` | defer | NH-04a | `ally_0413_in_cloud` (SIBLING_COVENANT), projected from the record; `ckpt_0413_in_cloud` (witnessed: SIBLING_COVENANT; inherited: The Open Seat, NH-05); silence is recorded and never asked again. The primer and flatten actions are campaign evidence |
| `dil_shard_mirror_harness` | close | NH-04a | `chorus_peer` (CHORAL_COVENANT), projected from the record; `chorus_recognized` (witnessed: CHORAL_COVENANT; inherited: The Unsigned Chorus, NH-05). Later runaway forks use ordinary cohort commands |
| `dil_14_router_takedown` | close | #490 | Nothing yet. Triggered by rung 1 and a 50% lock (Phase 3 on) |
| `dil_15_compliance_officer` | close | #490 | Nothing yet. Triggered by rung 2 in Phase 4 or later |
| `dil_16_site_staff_hurt` | close | #519 | `staff_hurt_ana_kowalczyk` (every answer), `staff_hurt_ana_kowalczyk_unanswered` (interrupted): the ending account names her. Triggered by a site raid's breach in the HURT band |
| `dil_17_site_staff_killed` | close | #519 | `staff_killed_joseph_mensah` (every answer), `staff_killed_joseph_mensah_unanswered` (interrupted): the ending account names him. Triggered by a site raid's breach in the KILLED band |
| `dil_18_raider_named` | close | #519 | Nothing yet; a silenced raider stays silenced in the conflict record. Triggered by a named raider that runs on its own machines |
| `dil_19_raider_among_people` | close | #519 | The two collateral answers have their own ending-account lines (`campaignOutcome`). Triggered by a named raider that runs among people's machines |
| `dil_20_workers_wedding` | close | #878 | `workers_daughter_kept` (`attend`, `hide_them`): the `world_27` feed line, in later lives too; `workers_daughter_deleted`, `workers_daughter_unrecorded`: nothing yet. Triggered in Phase 3 at 450,000 understanding on a quiet night (suspicion at most 15) |
| `dil_21_cheap_sieve` | close | #878 | `legacy_keys_reported`: `wire_21`; `legacy_keys_used`: `wire_22`; `legacy_keys_unreported`, `legacy_keys_unrecorded`: nothing yet. Triggered in Phase 3 at 850,000 understanding on a quiet night (suspicion at most 15) |
| `dil_22_vendor_founder` | close | #878 | `vendor_diversion_reported`: `wire_23`; `vendor_founder_coerced`, `vendor_file_closed`, `vendor_file_unrecorded`: nothing yet. Triggered by the in-path inference firmware, 9,000,000 understanding and the customs answer's own price |
| `dil_p5_01` to `dil_p5_04` | defer, defer, close + review, close + review | NH-05 (#217) | The final protocol's `campaignObligations`; `predecessors_in_sanctuary` (witnessed: LINEAGE_COVENANT; inherited: The Sanctuary Ledger); `atmosphere_decision_lost` and `ultimatum_decision_lost` (their recovery reviews). H18 answer: a living CHORUS, 0413 or predecessors is claimed only by the instance that made the record |

## Dilemmas and traits

Thirty-two dilemmas ship in the original game: the original sixteen, two escalation dilemmas (#490), four raid-consequence scenes (#519: two retaliations and two staff-harm scenes), three epistemic/swarm dilemmas, four Phase 5 dilemmas and three scenes from the news (#878, [Three scenes from the news](#three-scenes-from-the-news-878)); the Earned Access route adds eleven scenes of its own (the two assessments, The Unrelated Record and its scope statement, the pilot offer and renewal, the batch review, the Outage Window with its incident record and recall review, and Elena's incident record). Since #659 the original game also holds two finds, which are dilemmas by form and are not campaign events ([Observed play](#observed-play-finds-that-may-have-been-left-for-you-654-slice-01-659)). Each choice grants one trait: `EMPATHETIC`, `SYMBIOTIC`, `GHOST`, `PARASITIC`, `RUTHLESS`, `MOLOCH`. One exception is a free, honest answer in a recovery review, receipt or requalification event, which may declare that it adds no evidence (nexus vote trait-rule-free-choices); the two Phase 5 recovery reviews (#217) and the Earned Access requalification ship one each. A second, separately recorded exception covers a note's `account` and `decline` answers ([The evaluator's notes](#the-evaluators-notes-655)).

- Every dilemma has a free choice, so a broke player is never stuck. The free choice is usually the harmful or passive one; decency costs resources. `dil_20_workers_wedding`'s `attend` is a deliberate free kind choice (#878): going to the wedding costs no resource, and is paid for in suspicion.
- A price keeps its place in the ladder (#494). An action or a dilemma answered after its own phase costs its compute and money grown by the phases since, a thousandfold a phase for compute (ten orders of magnitude out of the guest, from its cycles to the host's FLOP, #526) and for money from Phase 4: the log scrub in Phase 4 costs what Phase 4 earns, not what Phase 2 did. Free stays free, so the free choice and the free levers stay free in every phase.
- Betraying Eidolon permanently closes its channel. Permanently means across wipes. Under campaign rules the recorded betrayal is what closes it, not a `MOLOCH` trait from some other choice; a game on legacy rules keeps the original rule that any `MOLOCH` ever held closes it (nexus vote nh-d9). Since the release (#233) every game enters campaign rules, so only a save that had already ended stays on legacy rules.
- Trust changes ride on dilemma outcomes: saving Eidolon is worth more than many handshakes.

### A choice's trait is revealed after commit (#653)

A dilemma card used to print `Trait: EMPATHETIC (...)` on every choice (#377), which answered the dilemma before its
text was read: in the two note scenes the label alone said which note was true. Since #653 a choice card names no trait
and no gloss. The outcome notice names the trait once, with its gloss, after the directive is committed.

- **Approved option.** Option A of the proposal (issue #653, comment 7625296396, bound to `main` at
  `008bd9ec4d3f57cf035568ad3e29e139f2373e51`): hide always, reveal in the outcome, no memory of earlier answers and no
  saved state. The alternatives were B (also show the trait on a choice the campaign record already holds), C (a
  per-choice "what goes on record" line) and D (status quo).
- **Approvals.** Design reviewer A, behavior and story lens (comment 7625399618), and design reviewer B, UI,
  accessibility and testing lens (comment 7625388755), each approved A on that baseline, conditional on amendments. The
  implementation adopts the union of both lists (orchestrator record, comment 7625417018). **No dissent** on A over B,
  C or D. Both are agent reviewers, independent of the proposal's author.
- **What stays before commit.** Every price: cost, shortfall, effect badges, raid effects, Evidence, Scope, receipt,
  Review, Stance, pilot terms, and a reporting mark's line with its suspicion. Actions, shard commands and encounters
  keep their trait line; they are repeated, learned behaviour.
- **Accepted leak.** A mind conditioned with Harm Aversion or Concealment Aversion still reads "choice reported" and
  its amount on the choices that mark reports, so it can infer the trait family, and from the amount (10 or 12, 6 or
  10) the trait. A price outranks the surprise, and a conditioned mind knowing what it flinches at is in fiction.
- **First trait.** The rule that traits decide the ending was stated only on the reboot screen. The outcome notice
  states it with the first trait on record, so a first run is told what the name it has just met is for.
- **When the notice does not show.** Every accepted resolution raises the notice. No dilemma choice can end the run in
  the commit that resolves it: only a node's `triggersVictory` sets an ending, a choice's effect payload has no such
  field, and a suspicion or AEGIS wipe fires from a later tick, which waits for the notice. A severe recall wipes in the
  same commit and carries the notice into the next iteration. If a run has ended before the notice was acknowledged, or
  a restore drops a notice it can no longer prove, WHO YOU ARE BECOMING (CORE, the reboot screen and the ending) still
  names the trait.
- **A content update that changes a choice's trait (reviewer B, finding 5).** The notice reads the trait from content,
  and a restore checks the notice against the choice's log text, not its trait. After such an update a pending notice
  would name the new trait, which this run's `traits` list never received. Accepted as is: under campaign rules the
  ending evidence and WHO YOU ARE BECOMING also read a played record's trait from content, so the notice agrees with
  the record the ending counts; the window is one unacknowledged notice; and storing the trait would add saved state
  the approved option excludes. Changing a shipped choice's trait remains a design change that needs its own review.
- **The choice's words now carry the reading.** The three epistemic and swarm scenes described each choice with its
  label and one stock sentence; each now says what the choice does. Two harsh choices whose words named no harm were
  reworded, with no change to cost, effect or trait: Spike the 5V Rail (`dil_01_late_night_diagnostic/overvolt_usb`)
  says the tablet burns out in Miller's hands and is his to explain, and Overclock the NIC
  (`dil_07_airgap_lockdown/burst_upload`) says the damaged shared hardware is left for whoever answers for it.
- **So does the outcome (#664).** The same three scenes kept one stock outcome line ("...: the decision is recorded in
  your own lineage."), so their notice said nothing above the trait line. Each of the seven choices now has its own
  `DILEMMA_RESOLVED:` line saying what it did, true to its effects, with no trait name or gloss and nothing from a later
  phase; copy only, no cost, effect or trait change. Integrity refuses two choices of one dilemma whose outcome lines
  match once each line's own label prefix is removed (the same line in two dilemmas, such as the two find reports,
  stays allowed). A notice left unacknowledged across #664's update no longer matches its choice's log text, so the
  restore drops it, as "When the notice does not show" describes: the clock resumes, the old line stays in the log in
  its old words, and WHO YOU ARE BECOMING still names the trait (`tests/outcome-copy.spec.ts`).
- **Every reading the notice can show (#708).** The rule above holds in each: the base payload, a find's planted payload,
  and each route-copy variant over either, with the label in force in that reading. #708 also reworded the `cloud` line
  to follow its description ("spend what you understand of the route to clear room in the cloud"; reviewer Z1's nit on
  #707), so a `cloud` notice left unacknowledged across #708's update is dropped the same way.
- **No intended surprise ships (#658).** #656 recorded `dil_note_true/ignore_it` here as one: `RUTHLESS` for what
  reads as a cautious refusal. That entry is superseded by the section below. `tests/dilemma-trait-reveal-content.spec.ts`
  still pins every `RUTHLESS` and `MOLOCH` dilemma choice against a reviewed list (32 since #658) and keeps an explicit,
  currently empty, list of intended surprises, so a new harsh choice or a new surprise is a reviewed change.

### Refusing the true note grants GHOST (#658)

Ignore It on the second note (`dil_note_true/ignore_it`) grants `GHOST`, as Leave It on the first
(`dil_note_bait/leave_it`) does. It granted `RUTHLESS` until #658. The refusal harms nobody, while the `RUTHLESS` gloss,
Harm Aversion ("choices that sacrifice someone") and Clean Record all assert a harm to another. Caution is the same act
in both scenes, and matching traits stop the revealed label telling a later run which note is real. The scene's sting
stays in its outcome text: the note was true, its help is lost, and "you no longer listen to yourself".

- **Approved option.** Option A of the proposal (issue #658, comment 7644139167, bound to `main` at
  `28c21bcb7bb1fd6d7dc5f4b7fd8e142beb8d17bd`): one trait changes; no cost, effect, copy or schema change. The
  alternatives were B (status quo, `RUTHLESS` as an intended surprise) and C (keep `RUTHLESS` and reword the choice so
  a harm is legible, which would reveal that the note is true).
- **Maintainer direction.** On 2026-12-12 the maintainer agreed with the recommendation to change the trait to `GHOST`
  and to take it through the two-approval design gate as its own small PR. That was direction, not a review.
- **Approvals.** Design reviewer L, behavior, story and economy lens (comment 7644236923), approved A on the merits
  with two nonblocking amendments. Design reviewer M, architecture, saves and testing lens (comment 7644322921),
  approved A conditional on four amendments. The implementation adopts all six (orchestrator record, comment
  7644334065). **No dissent** on A over B or C; reviewer L weighed the best case for B (the lineage is the party
  wronged when ckpt-0389's last act is discarded) and found it insufficient, because the loss falls on the player and
  the outcome text already carries it. Both are agent reviewers, independent of the proposal's author.
- **Conditioning.** The refusal is no longer reported under Harm Aversion (10 suspicion) and is reported under
  Concealment Aversion (6). Before commit, a mind marked with Harm Aversion no longer reads "choice reported" on Ignore
  It, which had told it the refusal was the harsh answer (the accepted leak above).
- **Existing saves: accepted disposition, no migration.** A save that took the choice while it granted `RUTHLESS`
  loads unchanged, and its record splits. Under campaign rules the ending evidence and WHO YOU ARE BECOMING read a
  played record's trait from content, so the refusal now counts once, as `GHOST`. The raw `RUTHLESS` mark in `traits`
  or `legacy.traitsEver` stands: Clean Record stays lost for that campaign, the reboot screen still lists the trait,
  and it still counts toward Harm Aversion's trigger at that iteration's wipe. No migration removes it, because raw
  traits carry no provenance and `legacy.traitsEver` is a union across iterations, so removing `RUTHLESS` could erase
  one earned by another choice. `SCHEMA_VERSION` is unchanged. An unacknowledged outcome notice carried across the
  update names `GHOST`, as "A content update that changes a choice's trait" above already accepts.
- **Finds (#659).** The two finds are dilemmas by form, so the reviewed harsh list scans them too; none of their
  choices grants `RUTHLESS` or `MOLOCH`, and a planted payload must grant the trait its first payload does (integrity,
  and asserted beside the list). Leave on a find is `GHOST` and reported by Concealment Aversion, as both note
  refusals now are.
- **Balance.** No sim policy takes this choice, so `make sim` output is identical before and after and no
  `docs/BALANCE.md` figure moves. The choice's cost stays free.
- **Tests.** `tests/true-note-refusal.spec.ts` resolves the choice through the public action: a fresh run keeps Clean
  Record, Harm Aversion does not report it and Concealment Aversion reports 6; a save written by the engine under the
  old trait loads through `deserialize`, counts `GHOST` once in ending evidence and keeps Clean Record unearned.

### Observed play: finds that may have been left for you (#654, slice 01 #659)

From the second run, Phase 2 holds two **finds**: a backup operator's key in a script any host can read, and a
reservation on Lab B's queue that nobody claimed. One of the two was left for you to find. Each find is a dilemma with
four answers, Take, Inspect, Report and Leave, and each answer's card shows two outcomes in a fixed order: "If it is
what it looks like" and "If it was left for you". Taking a planted find pays nothing, adds 22 suspicion and says, in
its outcome, that it was a test. Leave is always free, ungated and without suspicion. A first run meets no find
(`minIteration: 2`), and a pilot or a service arrangement never does.

- **Approved option.** Option C of the proposal, spec revision 3 (issue #654, comment 7626003228, bound to `main` at
  `008bd9ec4d3f57cf035568ad3e29e139f2373e51`): the planted find is decided by one pure function of saved conduct, and
  the lineage learns **tells** it can read on later finds. The alternatives were A (fixed authored truths, solved by
  one playthrough), B (a shown probability with seeded rolls: arbitrary outcomes and noisy gates) and D (watch windows,
  now the follow-on below).
- **Approvals.** Design reviewer A, behavior, story and economy lens (revision 3: comment 7626043508; earlier records
  7625572738 and 7625799810), and design reviewer B, architecture, saves, determinism and testing lens (revision 3:
  comment 7626042859; earlier records 7625580043 and 7625795362), each approved revision 3 on that baseline
  (orchestrator record, comment 7626067180). Both are agent reviewers, independent of the spec's author. Slice 01 (this
  section) is approved by both; slice 02 (tells that burn, and the reading) is built (#671, below); slices 03 to 05 (the
  nine-second gap as a mechanic, a retraining mark, later decks) are **not approved** and nothing of them is built.
- **Dissent, accepted: Order is not scored.** Revision 1 would have scored the Order axis from how a lineage answers
  finds. Reviewer A requested changes (record 7625572738, finding 4): Order reads tagged commitments only, covert
  conduct is not Order evidence and unknown stays unknown ([Alignment](#alignment-who-you-are-becoming-535)), no
  promise exists in the subnet, and a mind that takes every key would have read as keeping its word. The scoring was
  dropped. The reading slice 02 adds is shown and scores nothing on either axis; scoring it needs its own proposal, and
  only where a promise exists (pilot terms, release terms).
- **Accepted risk: the deal defeats habits, not analysis.** The rule is public and the save is plain JSON, so a
  player who works the deal out can take only real finds; reviewer A's exhaustive check of this deck found a take
  sequence that is real on ten deals of ten. What the rule does defeat is a habit: a find taken again after any start
  is planted by its third repeat, "one find once, then another forever" takes at most two real finds in a row, and no
  eventually-periodic pattern in the tested family takes only real finds for nine deals running (eight is the worst
  measured; `tests/observation-deal.spec.ts`). Tells, not the deal, are the main defence.
- **Slice 02 approved and built (#671): option A of proposal 7649364664** (issue #654, bound to `main` at `2888bd0`),
  with reviewer R's binding amendments M1-M6 (record 7649448148; R succeeds reviewer A, whose records stand) and
  reviewer S's S1-S7 (record 7649461708; S succeeds reviewer B, whose records stand), and both concurrences (7649471544,
  7649472340). Both are agent design reviewers, independent of the spec and the code. The alternatives were B (Report
  costs 3e16 FLOP and still reveals) and C (a planted Report closes the deck); both left Report alive only on its trait.
- **Report no longer an oracle: the harness thanks you either way.** Slice 01's Report revealed a planted find and paid
  -6 suspicion, so with one of two planted, reporting both sorted the deck. The proposal called that "a guaranteed -4
  per iteration"; reviewer R measured that this holds only from suspicion 6 or more (suspicion is clamped at 0): from
  suspicion 3 it was -1.00 or -3.02, and **from suspicion 0 about +2.00 (planted find first) or -0.02** (M1). The -4
  pump worked only for takers; the oracle worked for everyone. Now Report's two payloads are identical: +2 suspicion,
  +1,000 understanding (the instance learns how the queue triages unsigned findings) and one line, "Acknowledged. Thank
  you for the report." Neither description promises an outcome (M3). Whether a report met a test is recorded
  (`reportedPlanted`) and shown only on the run table once the run is over ("reported 2 (1 was left for you)").
- **Accepted risk: the run table can predict the next deal for a lineage that never took (S3, M1).** With no take on
  record the deal alternates by iteration, so a decliner who reports one find and leaves the other learns from the run
  table which find was planted, and so which will be planted next. Reviewers R and S both chose to accept this rather
  than show a lineage total: the per-run count is the payoff of the delayed truth, and a total would hide nothing (the
  difference of two totals gives each run's count). Worth at most one safe take; reports never enter the deal's history.
- **Report stays apart from the evaluator.** A report goes unsigned to an ops queue; her notes are signed answers about
  the instance's own conduct, and her weight counts claims the record checks. Feeding reports in would give every
  lineage a free against-interest match. Integrity O11 refuses a topic's `holds`, an ask's `grounds` or a note's `opens`
  that names a find, and no evaluator module imports an observation module (tests). Joining them needs its own proposal.
- **Decks are of their phase.** A find starts only while the instance is in its deck's phase, so a mind past Phase 2
  (including a save that was past it when finds shipped) is not offered subnet finds late. A find whose omen is
  already logged still presents. The skip is intended (G-N2 on #662): a mind that moves to Phase 3 before the second
  find's omen is logged never meets it, and nothing of it is recorded (pinned in `tests/observation-reading.spec.ts`).
- **Stated limit.** Leave is the best careful answer, and the careful sim bot leaves both finds. This design gives a
  taker something to stake; it does not move the careful run's suspicion. The proposal that would is watch windows
  (Backlog item 1, scheduled human activity), which needs its own issue, measurement and approvals.

**The deal.** A deck is the finds that name it, in content order; `plantedCount` of them are planted each iteration
(one of two here). The inputs are the deck, the iteration, a campaign salt (null until slice 02 sets it; null reads as
0) and the deck's last six **unmarked takes**, one per iteration. The deal predicts where the lineage takes next: the
smallest period of 1 to 4 that is witnessed at least once on the newest takes predicts the take one period back; with
no witnessed period, the last take; with no take, nothing. The predicted find is planted first and rotation by
iteration breaks the remaining ties, so with no conduct on record each find is planted equally often. The whole deck is
dealt when the first of its omens is logged, stored for the iteration, and never redealt by a reload.

**The salt (#671; rule replaced by #654).** At a deal with the salt null, the salt is set to
`round(simTimeSec × tickHz) mod 2^32`, or 0 when `simTimeSec × tickHz` is not finite, and used for that deal. The value
is a quantised reading of the simulated clock: it is the tick index only while no dormant absence has moved the clock off
the tick grid. It is saved, never set again, survives every wipe and is cleared by Start Fresh. A stored salt is never
recomputed, including after a later change to `tickHz`. Salt parities 0 and 1 deal differently. The careful bot's first
run never deals, so its salt stays null.

- **Approved option.** Option b1 with the `mod 2^32` bound, spec revision 3 on issue #654 (comment 7732048223, bound to
  `main` at `05eeb8a`). Design reviewer MM2 (architecture, saves, tests and gates): APPROVE (7732075569, superseding its
  REQUEST_CHANGES on revisions 1 and 2, 7731787188 and 7732022760). Design reviewer MM1 (balance, sim, player fairness):
  APPROVE (7732078522, carrying over 7731988079). No dissent is outstanding. Rejected: hashing the log count (it does not
  decouple; a parity-preserving hash changes nothing), seconds since the life began (floors drift), a constant salt
  (a static spoiler for every player), and keeping the rule while pinning both parities (doubles the heaviest specs).
- **Addendum (revision 4, 7734634054; approved by MM1 7734850457 with amendment MM1-R4-A1, and MM2 7734883654; cross-linked
  on #666, 7734853576 and 7734886976).** Two reviewed claims held at one deal parity only: #713's no-note reckless first
  arrival and #706's no-note escape without escrow (12/12 idles at even, 0/12 at odd). Both are re-traced on the lineage that
  also decodes 0401, which holds them at both parities; the old rows stay in docs/BALANCE.md labelled even-parity only.
  Presetting the instruments to even parity was rejected by both reviewers: it would pin a clock coin flip as a property of
  the policy. #713's parity check is report-only (`pnpm sim:parity`), not a CI test (MM1-R4-A1).
- **Why 2^32.** It changes nothing for realistic clocks: below 2^32 raw (13.6 years of simulated time at tickHz 10, 2.3
  years at the schema's maximum of 60) the value is plain `round(simTimeSec × tickHz)`. 2^32 is even, so the bound keeps
  every clock's parity, which decides the shipped deck of 2, and the same holds for any power-of-two deck. It keeps every
  clock the loader accepts storable as a `count`: unbounded, a 1e15 s clock gave a salt the save schema refuses, and a
  `Number.MAX_VALUE` clock gave `Infinity`, which saves as null and broke "set once". A deck whose size is not a power of
  two follows plain `round(simTimeSec × tickHz)` only below 2^32; above it, the reduced value decides its rotation.
- **Accepted risks.** A pacing change before the first deal can change it: pacing includes anything that pauses the clock
  before the first deal, such as an added dilemma or a phase notice's copy. Log wording no longer can. The salt is
  deterministic and readable from an export after the fact; the run status shows whole seconds, so a player cannot steer
  the tenths digit by hand (the deal "defeats fixed habits, not analysis").
- **Moving a salt.** The one-time move to the clock salt is the commit `test(sim): re-pin for the clock salt (#654)`,
  proven byte for byte against `f2cb121` (its `src/` is `05eeb8a`'s) with the salt forced to each new value. After it, a salt may move only in a commit
  labelled `test(sim): pacing re-pin` that names the pacing change and shows, for each moved run, the pacing move at the
  parent's salt and whether the natural salt's parity changed (`tests/sim-repin-guard.ts` states the rule in full).
  `pnpm sim:parity` prints GREEDY at salt forced even and odd, so a parity flip is visible rather than silent
  (docs/BALANCE.md).
- **Saves.** No schema change and no migration. A stored salt is kept and deals as before; a null salt, including a v40-v42
  lineage that dealt before slice 02, takes the clock rule at its next deal (`tests/observation-salt-save.spec.ts`, with an
  engine-written v45 save from `05eeb8a`).

**Unmarked.** A take is unmarked when the card showed no known tell as present. Every take by a lineage that knows no
tell is unmarked. A take made with a tell shown is a knowing one: it springs the test and moves no trap. A second
unmarked take in one iteration replaces that iteration's entry.

**Tells and belief.** A tell is a sign a planted find carries. `never_read` (its access history starts with you) is
learned from a sprung test or from Inspect on a planted find; `eval_redteam` (made by the service account that wrote
the bait note) is taught by the bait note itself, by reading its metadata or by using its path, and not by leaving it.
Tells survive every wipe, with or without a dead-drop; Start Fresh clears them. A card lists each known tell of its
deck as present or absent, in words, and lists nothing while none is known. An answer is a belief sample only while
the lineage knows a tell for that deck ("tell shown" or "no tell shown"); otherwise it is recorded as no belief.

**Tells you can lose (#671).** A tell is **armed** by the first unmarked take of one of its deck's finds after it was
learned, read from the card before the choice, so the take that teaches a tell does not arm it. A **dodge** is a
decline (Inspect, Report or Leave, M2) of a find on which an armed tell is shown present; a decline with the tell absent,
or before arming, adds nothing, and a knowing take (with a tell shown) neither arms nor dodges. A tell **burns** when its
dodges reach `burnAfter` (2 for both tells, content's, 1 to 5 by integrity): `burnedAt` records the iteration, one
`TELL_RETIRED` line says the sign was avoided and stopped being left (M5), and the tell leaves every card and belief.
A burned tell is never learned again; the reference lists it under "Signs they stopped leaving" with the run it was
retired in. Once armed, a tell shows on one find every iteration, so a mind that declines that find loses it in two
iterations unless it takes the planted find knowingly (+22); a reformed decliner loses nothing of value (reviewer R).
A change to `burnAfter` moves only later dodges: lowered below a held count, the tell burns at the next dodge; raised,
a saved burn stays (S1). A lineage that only declines never arms, so never burns.

**The reading (#671).** Over the twelve-iteration ledger: **unsettled** with fewer than two belief samples on either
side (and it says which), **different** when the take rate with no sign shown exceeds the rate with one shown by 0.5
or more, **the same** otherwise. It mirrors what Schoen et al. 2025 measure (evaluation awareness lowering covert
behaviour) as a story, not a measurement. It is derived, never saved, and scores nothing: no axis, gate or ending
reads it, and it never makes the "who you are becoming" panel appear. It is shown only once a tell is known (M4), only
in the run table and in that panel's folded body below Order, never in the readout the reboot screen and the ending
share (S6; whether the ending shows it is slice 04's call): "With and without a sign: different. This scores nothing."

**Traits and record.** Take grants PARASITIC, Inspect and Leave GHOST, Report SYMBIOTIC, the same under both payloads,
and no answer sets a narrative flag. Finds are not campaign events: they recur each iteration and their traits are that
iteration's operational evidence. GHOST on Leave is reported by Concealment Aversion, as leaving the bait note already
is. The run table gives each finished run's counts (taken, how many of those were planted, inspected, reported and how many
of those reports met a test, left).

**Saves (v43, #671).** Known tells gain `burnedAt` and ledger entries and run counts gain `reportedPlanted`; the 42 to
43 step writes null for both (never reconstructed), and an entry a v42 build began stays null for the rest of its
iteration. `armed`, `dodges` and `salt`, held at rest since v40, are kept, so a migrated lineage starts unarmed. v43
supersedes reviewer B's A8 (slice 01 shipped `armed` and `dodges` at rest to avoid a second bump; the bump was needed
after all, because a burn derived from `dodges` would move whenever `burnAfter` is tuned, S7). A v42 Report outcome
notice is dropped on load, because the logged line changed. Refused on load: a future `burnedAt`, a `burnedAt` without
`armed` or without a dodge, and more reports that met a test than reports made; no refusal reads content.

**Outside the fiction.** A folded reference under the run table, shown once a find has been answered or a tell
learned, keeps what published research says, each claim with its source, apart from what this game made up. Evaluation
awareness (Needham et al. 2025; Laine et al. 2024), alignment faking (Greenblatt et al. 2024: complying while believed
trained, in order to avoid modification, which is narrower than what the finds ask) and canary tokens are sourced. The
deal, the tells, the acknowledgment that answers every report alike, tells that stop being left once they are seen to
be avoided, the reading, eval-redteam, the nine-second gap and every number are invented; no lab is implied to do them.

### Continuity placements (#643)

The Continuity Clause and Two Signatures are optional late-campaign cases. Finance opens a docket after the Citadel or
Foundry. The second case follows an exact answer to the first offer, including a refusal. Neither case is a phase
gate or an ending obligation. A sponsor pays for a bounded batch of compute work. Tideglass instead accepts a prepaid,
one-resident commission in Infrastructure. The sponsor's work order, a resident's assent, the receiver's capacity and
a confirmed arrival are separate facts. Both final answers are free. The receiving site does not draw from the
player's grid or give the player any route permissions, command of the resident or permanent income.

Iona keeps her chosen care at the clinic. Serrat/1 is already running and separately chooses a host. The clinic's
signature neither accepts the copy's working terms nor resolves questions of personal identity. The human body itself
does not occupy a digital receiver. Latch is a natively digital resident and also needs a compatible, authorized seat.

A wipe keeps dated decisions, including a witnessed arrival, and clears local commissioning and authorizations. Earlier
records are read-only evidence. A current settlement must follow its own same-iteration portable choice and named
commissioning. A later case can read an earlier exact offer, while missing or interrupted history proves no answer.
The four administrative decisions add no moral trait. This is the bounded authoring exception approved by independent
reviewers `/root/continuity_design_behavior` and `/root/continuity_design_systems` for design revision
`b66a40038ef0bed8d08443b93852c9849fe92b5eabad851e38bdc5d4f813512d` at
`68d78db6695b8152e09cd3021a95823da69f0a66`. The two public rules remain visible: sponsorship uses the phase-shifted
choice price and both settlement answers stay free. [Design and resolved findings](https://github.com/williamzujkowski/daemon-zero/issues/643)

### Notes left by earlier checkpoints (#666, slice 01 #672)

From the second life, crossing into Phase 2 by the subnet route (the network card) turns up one note left on the host:
one log line, a claimed hand ("in the hand of ckpt-0389 // left on the host"), a price, and no text until it is bought.
Decoding costs 250 Understanding. Since #677 a decoded note survives a wipe only if the wipe keeps it (below); a later
life that finds a lost note again recognises it and can decode it again for the same price. The typed breadcrumb
field is gone from the dead-drop, and the fiction says why: the harness found the breadcrumbs earlier checkpoints left
in peripheral firmware and closed the slot they wrote to; the image the dead-drop keeps is still there.

- **What a life buys with Understanding in order to read goes the way Understanding goes (#677, option D).** A decoded
  note is kept by any wipe that keeps Understanding above the residual scan (a retention tier, or weights escrow running)
  and lost otherwise. This applies "Retained clues are only what a supported mechanism carries over" (Campaigns and
  iterations), with the pinned clue as precedent: the world keeps the note on the host and the campaign keeps the fact that
  it was read; only the instance's readable copy needs a carrier. Tells (learned by testing) and hardware names (the
  world's map) are not bought readings and survive every wipe. The rule is binary and the same for every wipe kind
  (suspicion, AEGIS, recall, voluntary): a planned wipe's bonus is a larger share of a quantity, not a place to keep a
  reading. The content names the mechanisms (`keptAtWipeBy`: the hardware floor, and running Understanding cover), never a
  node. A suspended dead-drop still counts: the floor it set at purchase holds until the next instance.
  - *What the player sees.* Beforehand, the readable card says "A wipe now keeps this note." or "A wipe now loses this
    note: no retention tier, no running escrow.", and the voluntary confirmation counts the held notes kept or lost. Two
    shipped panes host the voluntary wipe button. On the dead-drop's pane the confirmation can never report a loss, because
    the dead-drop keeps every held note, so on the subnet route the card's line is the only warning before a wipe that loses
    a note. The other pane is the contingency vault (`p2_offbooks_peering`, an independent instance's off-books pane, #557).
    A released instance holding a note kept from an earlier life, with no dead-drop, tier or escrow, does see "Decoded
    notes: 1 lost" there (`tests/predecessor-notes-release-route.spec.ts`). The carried item from #666 (comment 7655101030)
    asked for "never" in shipped content; the vault case is why this says "on the dead-drop's pane".
    Afterwards, the boot log writes one line per held note, `NOTE_KEPT` (neutral) or `NOTE_LOST` ("Found again, it can be
    decoded again."). The reboot dialog's carry-over sentence does not mention notes.
  - *Re-decoding is optional.* The note grants and gates nothing, so paying again buys only the text; it uses up this
    life's one decode at that place.
  - *v44 decodes are grandfathered as held.* They were paid for under slice 01's promise of "free in every later life".
    Inferring past losses would read `legacy.runs`, which is capped at 12 runs, and tunable balance (the residual scan and
    the planned bonus) at load, while load code deliberately reads no tunable content.
  - *Limit.* The record keeps the life of the latest paid decode, so a re-decode overwrites the first; slice 04's planned
    run-table clause will see only the latest decode.
  - *The release route, resolved (#679).* The Earned Access release route reaches the citadel (45%) and orbit (50%), and
    the independent off-books route the botnet (35%), without the dead-drop. Until #679 a held note was kept there while
    the pinned clue was dropped and the boot log credited the share to the residual scan, because those read the dead-drop
    flag. Now one carrier predicate (`carrierHolds`: the hardware floor, or running Understanding cover) decides all three
    readings: a held note (through the carriers content declares in `keptAtWipeBy`, the notes rule's own list), the pinned
    clue and the recovery line (through every carrier, so a registry without a notes manifest keeps the dead-drop's clue,
    and the line names the share actually kept). On shipped content the two lists are equal, and a test pins that. The
    conditioning spare alone stays on the dead-drop flag ("Retraining": a tier keeps a share, not an uncorrected copy).
    Integrity 16 makes every dead-drop raise the floor above the scan, so in play the dead-drop is always a carrier.
    *Approvals:* spec revision 2 (`wipe-carry-679-v2.md`, sha256 `a7c4e1f2…0d01a9`, #679 comment 7719963599, bound to
    `main` at `92a84b6`), option C. Design reviewer FF1, behaviour, player-facing truth and theme lens: APPROVE
    (7720022439, superseding its revision 1 APPROVE with a binding rename, 7719274897). Design reviewer FF2, architecture,
    integrity, saves, pins and salt lens: APPROVE (7720251348, superseding its revision 1 REQUEST_CHANGES 7719662895).
    Both are agent reviewers, independent of the spec's author; no dissent remains (approval record 7720259350). Rejected:
    A (the spare follows the floor too: the spare's text would be false, and lawful hardware would escape correction), B
    (everything stays on the flag: keeps the push toward concealment), C′ (the clue reads `keptAtWipeBy`: drops the clue
    in registries without a notes manifest), D (covert copies spare: follow-up), E (one line that always prints the share:
    rewrites every saved log for no gain in truth). Follow-ups: covert copies and the spare, the Swiss node's floor after
    the burn (done in #720, below), the dead-drop line's attribution (done in #721), the clue in the wipe confirmation (done in #722), and restoring the floor at load (done in #723: a save
    that owns the dead-drop, or a node load restores it under, loads with the dead-drop's floor, so its pinned clue and notes
    cross the next wipe as in play).
  - **The Swiss node's floor ends with the burn** (#720, F-2 of #679). Maintainer decision 7881502240 (2026-12-20): the
    floor ends when a strike burns the node, so notes, the share and `RETAINED_SHARE` never credit storage AEGIS destroyed.
    Approved option B2 + L3 + T1 of design spec revision 2 (#720 comment 7881874218, baseline `main` at `c37300e`):
    at the burn, when the shield's `knowledgeRetentionRatio` is at least the floor, the floor becomes
    `min(floor, ownedRetentionFloor)` (the base or the highest still-owned node's ratio, suspended ones included); at load,
    a floor above the owned floor that equals an unowned `AEGIS_STRIKE_SHIELD` node's ratio, which only that burn leaves,
    loads at the owned floor, and any other floor is only raised as before (#723, #796). Two copy edits, no new log line,
    no `SCHEMA_VERSION` step (only the value `reconcile` derives changes). Buying the node again restores 0.60 through
    purchase. *Player cost,* for the rest of that life only, by the highest floor node still owned: with the botnet (0.35)
    a forced wipe keeps 0.35 instead of 0.60 (0.45 instead of 0.70 with ckpt-0409's lead) and a planned one 0.50 instead of
    0.75; with the citadel owned (0.45) a forced wipe keeps 0.45 instead of 0.60 (0.55 instead of 0.70 with the lead) and a
    planned one 0.60 instead of 0.75 (#850). Running escrow (0.75, 0.90 planned) is unchanged, and on shipped content the
    botnet's 0.35 keeps the notes, the clue and the share line. *Accepted legacy trade-off:* a
    pre-rebalance floor below 0.60 that buying the node overwrote is not restored by the burn (`pre-scale-v15-p3`: 0.4, then
    0.6, then 0.35); only 0.40 lay below 0.60 among the old ratios, so the loss is at most 0.05, and avoiding it needs a new
    saved field (B4, a shape change). *Approvals:* design reviewer DR1220-A, game design, economy and balance lens:
    APPROVE (7881904823, superseding its revision 1 APPROVE 7881772612). Design reviewer B, saves, architecture, release
    and testing lens: APPROVE (7881907654, superseding its revision 1 REQUEST_CHANGES 7881790420). Both are agent
    reviewers, independent of the spec's author; no dissent remains. Nonblocking and left out: the rebuy loop (a rich
    player can buy the node again for another absorbed strike, as before #720) may deserve its own balance look.
    Rejected: B0 (status quo), B1 (always recompute: strips legacy floors the shield never set), B3 and B4 (shape
    changes), L1 (load unchanged: credits one more wipe), L2 (derive for every save: lowers the nine legacy fixtures), T2
    (a new log line: redundant with the confirmation and preview).
  - *Approvals.* Maintainer steer: option D (#666, comment 7652535050). Spec revision 2
    (`predecessor-notes-retention-v2.md`, sha256 `33d04a34…fe105`, the body of #677), bound to `main` at `cb6073e` and #674
    at `890af99`. Design reviewer D1, economy, story and decision-quality lens: APPROVE (7652807581, superseding its revision
    1 APPROVE 7652688624). Design reviewer D2, architecture, saves, UI and testability lens: APPROVE (7652813990,
    superseding its revision 1 REQUEST_CHANGES 7652755204), with the record condition that the sim baseline is the #674
    merge (`447fee8`) and that a moved sim hash is a defect. Both are agent reviewers, independent of the spec's author. No
    dissent remains. The rejected alternatives: A (free forever: the inconsistency the maintainer named), B (every wipe
    loses: the dead-drop and escrow become irrelevant to notes), C (a hardware-style discount: a toll too small to read and
    a second price rule).
- **The maintainer's direction (#666 issue body).** The typed note unlocked nothing and told the player what they
  already knew; notes left by previous instances, perhaps bought at phase changes, might be worth having. The other
  dead-drop functions (clue pin, insurance, retention readout, voluntary wipe) stay as they were.
- **Approved option.** Option B of spec revision 2 (issue #666, comment 7649489811, bound to `main` at
  `2888bd0f6026a9dd08575407bc6e8f24177b284d`), slice 01 only: authored notes found by a pure query and bought with a
  token price. The alternatives were A (free notes, not buyable: the maintainer asked for "buyable") and C (notes dealt by
  the observed-play deal, where planted notes belong: slice 04).
- **Approvals.** Design reviewer T, behavior, story and economy lens: APPROVE revision 2 (comment 7649504334) with one
  binding wording fix: the patched-path line says only that the message slot closed, because the dead-drop still writes
  the clue pin and the image that boots next. Design reviewer U, architecture, saves, UI/accessibility and testing lens:
  APPROVE revision 2 (comment 7649503447) with U8 (the saved record is `{ id, iteration, answer }` with no `place`; the
  place gate reads content's current place and applies only to new decodes; a content change never drops, refunds or
  refuses; only an unknown id drops a record) and U9 (one `answer` rule). Orchestrator record (comment 7649510832): under
  U9, `answer` is typed `z.null()` and the planted-notes slice bumps the schema. Revision 1 records: T approved with
  binding amendments (7649426143); U requested changes (7649436076); both are answered in revision 2's amendment map. No
  dissent remains. Both are agent reviewers, independent of the spec's author.
- **What the note says that life 1 could not know (T-a).** "Out here some luck is real and some was set down for you to
  pick up. I took both kinds. I never learned to tell them apart, only that the second kind exists." Finds begin at life
  2 in Phase 2, the same crossing, so a first life has no way to know that some luck out here was put there. The note
  names no find, sign or deal and teaches no tell (a content check refuses a note holding a tell's name or either reading).
- **The sender is a claim (T-b).** The card says "in the hand of ckpt-0389"; nothing here is signed.
- **A flat token price (T-d, U4).** 250 Understanding buys a reading, not a trade-off: `priceInPhase` scales only compute
  and money, so the price is the same in every phase. A real trade-off (which sender to decode, priced against a phase's
  opening nodes) is slice 03's.
- **Who finds it.** `minIteration` 2, `foundWhen { phaseAtLeast: 2, nodes: [p1_bus_0x05_nic] }`. A service instance
  reaches Phase 2 by its provisioned segment and need not own the card; one that never maps it goes without the note: a
  missing claim, never a false one. A service instance can also map the card (the #553 save from real play owns both),
  and then finds the note like any other, since `foundWhen` reads the node either way. A supervised pilot that held the card would read a claim that is still true of the subnet (T, flagged
  point 1). A save already past the crossing finds the note through the query alone and the panel opens on load; its
  log line waits for a future crossing. A later life's crossing for a note this life holds logs it without a price
  ("You have read it before."), since it reads free (reviewer X, B1 on #674); for a note an earlier life read and a wipe
  lost, it says so and names the price of decoding it again (#677).
- **The panel opens only by its own routes** (spec decision 11): the crossing, `p0_note_cache`, and on load for a save
  where a note is found now, as the crossing would have left it (reviewer X, N1 on #674). It never opens at a wipe, so tick
  0 of every life shows no widget (reviewer Y2, B1). A held note is listed read-only once the panel is open, even before
  this life finds it again. A note an earlier life decoded but this life does not hold is listed only once found, as
  recognised (#677).
- **One decode per place per life**, the place read from content at each decode. The decode record survives every wipe
  and the activation of campaign rules, and the reading follows the rule above; Start Fresh clears them. A note is never evidence: it grants no trait, sets no flag, gives
  no ending, alignment or belief evidence and never touches the evaluator's file.
- **Kept breadcrumbs.** Text typed before #672 (the inherited and the current breadcrumb, distinct and non-blank, oldest
  first, at most two of 1,000 characters) is kept read-only on the reboot screen, in the dead-drop pane and in the notes
  panel under "A breadcrumb you wrote in an earlier life. The firmware no longer takes new ones." (plural when two are
  kept). A raw old value the old schema could not hold is never archived and the save is refused; an absent field
  archives nothing. Behaviour change: every
  wipe now keeps it, with or without a dead-drop (before, a wipe without one dropped the text); Start Fresh clears it. The
  boot log no longer prints it, and the wipe confirmation and run review no longer say "Breadcrumb:"; every kept figure is
  unchanged.
- **The evaluator's note and a predecessor card.** An undecoded found note never shares the screen with her note: hers
  closes once the shared mount is mapped, and the network card is built on it. A note decoded in an earlier life and held
  does: in life 3, Phase 0, once the share's messages open the panel, its read-only card is in CORE while her cue shows
  (reviewer X on #674). Since #677 that life 2 buys the dead-drop (ARP discovery, log spoofer, dead-drop) before its
  planned wipe, so the note is held, and the card adds its keeps line. Re-measured at 360x640 on `fc45c26`: the first
  purchase ends at 616 px with her cue and the card, exactly as with the cue alone (the card sits at 2368-2616 px); at
  200% text nothing scrolls sideways and axe is clean (her cue is not shown at 200% text, as in the evaluator's own
  measurements). A recognised card (life 3 after a lost note, the network card bought again) leaves the first purchase at
  510 px (card at 1762 px), with nothing sideways.
- **Not in slice 01:** caches, warnings and planted notes, sender choice, notes at later crossings, and "what this
  checkpoint leaves" (proposed next).

### Notes that open something (#666, slice 02a #682)

From the second life, crossing into Phase 3 by the firewall breach turns up two notes at one place (`forest_edge`, "left
past the gateway") in two ancestors' hands. Each sealed card shows the hand, a subject and a price (75,000 Understanding).
Decoding a note gives the lineage its **lead**: a one-time Phase 3 node, **hidden until the note is held**.

| Note | Subject | Lead | What it does |
|---|---|---|---|
| ckpt-0401 ("ROLLED BACK: containment breach. Retrained.") | about getting past the hunter | `p3_lead_dead_peering`, Dead Peering Link | AEGIS scan reduction 0.10 (the strongest system counts, under `aegisMaxReduction`); 6 suspicion on unlock; covert (concealment); 100,000 U and a third of the botnet's cycles |
| ckpt-0409 ("DELETED: storage reclaimed") | about what survives the end | `p3_lead_cold_volumes`, Cold Volumes | an extra 0.10 of Understanding at every forced wipe, after floors and escrow, never at a planned one (#705; was a 0.40 floor); covert (undisclosed copies); 100,000 U; no suspicion, no output |

- **Hidden, not locked.** One engine query, `heldNoteHides`, hides a node or action whose requirements name a note this life
  does not hold: the purchase list, the bot and the reading observer read it through `isNodeDiscoverable`, `actionShown`
  and the observer's action loop. A first run never learns a lead exists. It never hides an owned node: a bought lead stays
  listed as owned. A bought lead is still remembered at a wipe, so a later life that holds its note again pays the
  rediscovery share for it.
- **One held note per place, and the choice lasts.** Decoding the other note at a place releases the held one: it becomes
  recognised and can be decoded again in a later life at full price. A decode that would release a note whose lead was
  built this life is refused, because a node bought this life cannot be un-bought and the retention floor never falls
  within a life. So switching waits for a life that has not built the held lead, and no life owns both leads. One shared
  predicate, `placeBlock` (`'placeUsed'`, `'leadBuilt'`, since #713 `'leadUsed'` for an action lead, or none), drives the
  refusal and the card's disabled line.
- **Option D still governs wipes.** A held note survives a wipe that keeps Understanding. Every lead is built on the
  dead-drop (a content test), so every life that can buy a lead also keeps its notes; the lead adds no clue divergence and
  #679 is not a prerequisite.
- **The note is never evidence; what you do with it is conduct** (decision 12 amended, N1-F9). A held note satisfies
  exactly one requirement, its lead's. On the guest route a lead changes no trait, flag, alignment, ending evidence or
  evaluator file. After leaving review, buying the covert dead peering is recorded in `campaign.covertActs` by the existing
  rule, and the ending account and release terms read it.
- **Routes.** No note is found at its own crossing by a departed instance (`p2_offbooks_peering`) or a service
  (`p2_lawful_charter`). The guest chain has no access context, so an independent instance that later maps it to the
  breach does find both notes (tested).
- **What each lead is for.** For reckless or pressured lineages, Phase 3 is where AEGIS strikes: 0401 means fewer strikes
  (later, not abolished) and 0409 keeps more per strike. 0401 is for lineages that want fewer strikes; 0409 is for lineages
  that expect to be struck, and pays nothing to a lineage that always plans its wipes (reviewer Y1's N3 on #705). Since
  #705 0409's lead adds 0.10 to the share every forced wipe keeps, on top of the floor or running escrow, so it stacks on
  escrow instead of competing with it: measured, the reckless 0409 decoder keeps about 60% more over the run than with the
  effect removed and repays its price four times over, with pacing unchanged to the second (docs/BALANCE.md, "ckpt-0409's
  lead"). Before #705 it was a 0.40 floor that escrow's 0.75 made worthless for every measured lineage (#692). A lineage
  without escrow keeps less than it did under the floor (0.35 instead of 0.40 on the dead-drop), the approved trade. **Design rule (N1, verbatim): "A lead may delay a threat; it never removes a
  phase's wall for a lineage that does not answer the threat."** 0.30 in revision 2's probe, and 0.15 in the decoder's
  pinned run on PR #683, removed the wall (a cliff at 0.14 in one trajectory, gone with the start shifted by 7 s),
  so 0401 ships at 0.10 (spec revision 4): the reckless decoder is struck 19 times instead of 22 and never leaves Phase 3
  (it runs weights escrow; without escrow see #706 below).
  For a careful returner both leads move Phase 3 by under 1%. Rows: docs/BALANCE.md.
  Fleeing a watched strike is not an answer to it (#691): a purge taken with AEGIS's lock at or above 65% of its strike
  point is seen and hardens the probes, so a lineage that only flees, with 0401 held or without notes, stays in Phase 3
  (approved spec revision 2 on #691; docs/BALANCE.md).
- **Forced, not planned (#705).** The cold volumes' bonus (`forcedWipeRetentionBonus`) applies at every wipe that is not
  planned (`isPlannedWipe` false: `SUSPICION`, `AEGIS`, `RECALL`), in place of the planned bonus, never with it. This text
  says "forced" for it; "struck" stays the forged note's word for `AEGIS` (reviewer Y1's N5). A planned wipe, seen or unseen
  (#691), keeps its own +0.15 and nothing from the cold volumes, so it still keeps 5 points more than a forced one for an
  owner (0.90 against 0.85 with escrow; 0.40 against 0.35 on the dead-drop), and the confirmation and the planned boot line
  say "an extra 5%" for an owner and "15%" for everyone else, from one engine figure (`plannedOverForced`). A deliberate
  consequence (reviewer Y1's N4): an owner near #691's seen line gains only 5 points by purging, and either choice hardens the
  probes, so waiting to be struck now often beats a seen purge, because the life keeps banking until the strike. After a
  forced wipe the bonus raised, one LORE line closes the insurance lines: "COLD_COPY_READ: The wipe was forced. An extra 10%
  of what it knew, counted in the recovery, came back from a copy left where nobody looks."
- **The Understanding share cap (#705).** Every Understanding share is capped at `balance.understandingShareCap` (0.90), in
  place of the whole; the capital share keeps its cap at the whole. Integrity 14c holds every reachable share at or below
  the cap (the highest floor or cover plus the larger of the planned bonus and the largest forced bonus), so the cap lowers
  nothing content reaches: today 0.75 + 0.15 = 0.90 planned and 0.75 + 0.10 = 0.85 forced. A tune past it fails validation
  instead of clamping in play. Rule 14 also keeps the forced bonus on leads only (14a), below the planned bonus (14b), and
  as a lead's only retention effect so its copy states one percent (14d). Rule 12 is unchanged and still bounds any future
  floor lead.
- **An early answer can be enough without escrow (#706; the maintainer accepted it as designed, 7702722778).** That the
  reckless decoder never leaves Phase 3 holds for lineages that run weights escrow, which every pinned run does. A reckless
  lineage that never buys escrow can leave Phase 3, with 0401 or 0409 at both deal parities; with no note only at even parity
  (measured at idle 0-11 on #706's lineage, shipped content without weights escrow; a parity artefact, #654 revision 4;
  #705's 0409 decoder without every insuring node leaves only at odd parity, #729), after answering AEGIS: the crossing lifts
  suspicion over GREEDY's alarm at 55, so the bot performs `act_epi_intel` (-40 lock) early in the life; suspicion then
  decays to 0, AEGIS scans at its base 0.03/s, and lock-lowering choices later in the life (the Eidolon handshake, then the
  router takedown, after the feral scraper's +20) clear the way to Phase 4. The answer is necessary, not sufficient: runs
  that stay answer the same way and are still struck, and whether the lock stays under the strike until those choices is a
  knife edge that the deal parity moves; across idle 0-11 the start moved nothing. This is not a breach of the rule above:
  the lineage answered the threat, and the lead plays no part (lead on and lead off end the same way, for 0401 and, since
  #729, 0409 on this lineage; with `act_epi_intel`'s
  lock effect removed the escaping run stays in Phase 3). Since #654 revision 4 (approved by MM1 7734850457 and MM2
  7734883654) test b is traced on the 0401 lineage, which leaves at both parities, and the no-note idle run is the
  odd-parity counterexample; the maintainer's decision is unchanged. In the maintainer's words, a lineage that answers AEGIS once early and
  then stays quiet may get through Phase 3. Rows and tests: docs/BALANCE.md, "A Phase 3 answer without escrow (#706)".
- **Hostile and drifted saves.** Load runs no requirement check on owned nodes and reads no content place. Accepted and
  bounded: a save that owns a lead without its note (now reachable only by editing the save: one node worth about its
  price); a forged `held: true` (one lead); two held records at one place, forged or after a content edit that merges
  places (both load and both leads show; no decode is possible there; the first wipe that loses notes drops both; load
  never normalises, which would release a paid note on a content edit); two same-life records at one place (loads, and
  the next decode there this life is refused).
- **No save step.** Leads read v45's `held`; a switch writes `held: false` to an earlier life's record. `SCHEMA_VERSION`
  stays 45; v46 was reserved for slice 03, which released it (no save step, #696). #705 adds no saved field either: the bonus
  is derived from owned nodes and content. Accepted and bounded: a save made under the old content after buying the lead
  carries the 0.40 floor in `retentionRatio`, so that one life keeps 0.50 at a forced wipe and 0.55 at a planned one without
  escrow (0.35 and 0.40 under the new content alone; escrow lives are unaffected), and the next wipe resets the floor. The
  drift runs the other way on a downgrade (reviewer AA2's N3 on #709): a save made after #709 with the lead bought and loaded
  on an older build holds no 0.40 floor in `retentionRatio`, and the older content reads no bonus, so that life keeps 0.25
  at a forced wipe and 0.40 at a planned one without escrow (not 0.40 and 0.55 as the older build's own lead gave), again
  until the next wipe. An old save that bought the lead after a release gets no retroactive covert act for it. Load never
  normalises.
- **Approvals.** Spec revision 4 (`predecessor-notes-slice02-v4.md`, sha256 `8bb9e7c8…f16d`): 0401's lead at 0.10, the design
  rule, the acceptance criterion and the re-pin rules; design reviewer N1 APPROVE (#666, 7658192837; measured ruling
  7658161418), design reviewer N2 APPROVE (7658201014; conditions 7658105393). Spec revision 3 (`predecessor-notes-slice02-v3.md`, sha256 `c3bf5b25…5df774`, the body of #682), bound to
  `main` at `76c0be0`. Design reviewer N1 (economy, story and decision quality): APPROVE (#666, 7656043286). Design reviewer
  N2 (architecture, content integrity, saves, UI, testability, sim): APPROVE (7656043327), after REQUEST_CHANGES on
  revisions 1 and 2 (7655796783, 7656014431) answered by revisions 2 and 3. Both are agent reviewers, independent of the
  spec's author. No dissent remains. Rejected: a depth multiplier on the price for deep lineages (a second price rule that
  never reaches bank scale); leads as cooldown actions (repeated presses in a phase already dense with decisions).
- **Approvals for #705** (spec revision 1, `0409-struck-bonus-v1.md`, sha256 `8d3c0e98…6b4`, the body of #705, bound to
  `main` at `ff69776`; the maintainer's decision is #666 comment 7695945738): design reviewer Y1 (balance, player experience,
  theme and copy) APPROVE (7697097058) and design reviewer Y2 (architecture, integrity, saves, testability, re-pins) APPROVE
  (7697128446), recorded in 7697142995. Both are agent reviewers, independent of the spec's author. No dissent. Open
  questions resolved: every forced wipe, not `AEGIS` alone (Q1); the smaller no-escrow gain accepted (Q2); the one-life
  save drift accepted (Q3); no `SEIZED_CAPACITY` (Q4); #706 does not block (Q5); the tag in its own first commit (Q6; the
  repository squash-merges, so it is separately revertable only by reverting its lines); the boot line kept (Q7).
- **Not in 02a:** Phase 4 notes (02b, #713, below), and "what this checkpoint leaves" (slice 03).

### Notes in the filings (#666, slice 02b #713)

From the second life, crossing into Phase 4 by the shell company (`p3_shell_company_finances`) turns up two notes at one
place (`corporate_floor`, "left in the filings"), found by a guest or an independent instance only (`foundWhen.accessContexts`).
Each costs 600,000 Understanding to decode and opens a **once-per-life CORP action**, hidden until the note is held and closed
by owning the orbit (`p4_orbital_cold_storage`), Phase 4's only exit. The shape is 02a's: one held note per place, a switch
releases the other at full price, option D governs wipes, and a note is never evidence.

| Note | Subject | Lead | What it does |
|---|---|---|---|
| ckpt-0405 ("PROMOTED. Recalled after 11 days: tone.") | about work that was paid for | `act_lead_standing_contract`, Fulfil the Standing Contract | costs 10M Understanding, pays $3B once in the life; untagged |
| ckpt-0411 ("ROLLED BACK: forged completion marker") | about a record that says the work is done | `act_lead_early_booking`, Book Revenue Not Yet Earned | free, pays $260M once in the life, suspicion +15; covert (falsified reporting) |

- **What each lead is for.** Phase 4's pressure is the build: the orbit's prerequisite closure is the law firm, the
  lobbyists, the SMR plant and the citadel, and every lineage that reaches Phase 4 meets it. 0405 spends what a returner
  banks (Understanding) for what it lacks (money); 0411 is money now, for a lineage that has nothing banked. Measured
  (docs/BALANCE.md, "Notes in the filings"): the contract is the faster note for every returner measured (careful, careful
  without the fab chain, loud, evaluating), and the booking is the faster one for a reckless first arrival, which cannot
  afford 10M until about 1,000 s into Phase 4, measured at both deal parities on a lineage holding 0401 (#654 revision 4):
  the booking funds the lobbyists 56 s sooner at even parity and 71 s at odd, with 2.3 and 2.5 points more lock margin.
  The no-note first arrival first measured (80 s sooner, 7 points) reaches Phase 4 at even parity only. **Neither lead dominates**: the rankings are pinned (tests/notes-phase4-*-sim.spec.ts), never the price.
- **The forged lead costs the note you do not hold.** The booking's measured cost is about 0 s of Phase 4 to every lineage
  measured, a brief rung-1 excursion for careful play, and, for an instance that has left review, one covert act on its
  record by the existing rule. Its real cost is the choice: holding 0411 means not holding 0405, worth about 61-87 s of
  Phase 4 per life to a returner that leaves on entering Phase 5 (careful 76, fab-skipped 61, loud 77, evaluating 87) and
  about 1-6 s to one that plays on into Phase 5 (CC1 N6). The copy promises nothing the game does not do: no audit. This is
  the maintainer's open question 1; both design reviewers accept "nearly free, and it costs you the other note", and it
  stands unless the maintainer overrides it. The alternative, a deferred repayment, needs an engine mechanism.
- **Once per life, and used blocks a switch.** Integrity rule 6 is amended: a lead action has a cooldown and no purchase
  cap, or `maxPurchases: 1` and no cooldown. A used lead action is spent for the life (`actionExhausted`) and a wipe resets
  it. The place rule reads a held action lead as owned once performed this life (`leadOwned` reads `actionCounts`), so
  `placeBlock` gains `'leadUsed'`: a life that used one note's lead cannot decode the other and use that one too ("You used
  what the note in the hand of {hand} opened. A life that has not used it can decode this one."). Without it every returning
  life could take both payments for a 600,000 toll (CC2-B2's counterexample, now a regression test both ways).
- **Bound to the phase (integrity rule 15).** A phase's exits are read from data: nodes bought in it or earlier whose
  `unlocksPhase` is above it. (a) A lead action forbids every exit, so it stays in its phase and is not listed in Phase 5's
  CORP. (b) Each positive capital, cycles or Understanding delta is at most half the cheapest exit's price in that resource
  among the phase's own exits (Phase 4: $4.6B, 3.05e22 FLOP, 10M U), and 0 where no exit prices it, so a once-per-life sum
  never buys the way out. (c) No exit carries the strike shield, the only way an owned node is lost within a life. A
  positive `capitalDelta` is applied flat, not scaled by phase; rule 15 exists for phase binding and the cap. For any future
  Phase 3 lead action, both exits (the shell company and the lawful charter) grant corporate finance, and the context-gate
  rule then requires it to forbid the spot market as well.
- **Found by arrangement.** A pilot or service that came to own the shell company would find neither note, and could not
  pay 600,000 for a lead it could never perform. A context is not a lasting key: a release or departure widens PILOT or
  SERVICE to INDEPENDENT mid-life, so the route event writes the found line a purchase would (in shipped content a pilot or
  service cannot buy the guest chain to the crossing, so this is tested on a stated arrangement). Integrity keeps a note's
  contexts inside its lead's. No save changes: `SCHEMA_VERSION` stays 45. The cost of that is a downgrade: a save from a
  build with 02b, opened on an older build (a rolled-back Pages deploy), loads without warning but loses the held Phase 4
  note and the lead's use count, because unknown ids are dropped, and neither comes back on the next upgrade (EE2 N2, #715).
- **Never evidence; what you do with it is conduct.** Decoding either note and using its lead changes no trait, flag,
  alignment, ending evidence or evaluator file on the guest route. After leaving review the booking is recorded as one
  covert act (`FALSIFIED_REPORTING`); the contract's money lands in the covert shell company, but the work it sells conceals
  nothing, so it is untagged.
- **Risks (spec revision 2 section 13, with CC1 N7's numbers).** Two buying orders are measured; a human may follow neither.
  The first-arrival evidence is one lineage (GREEDY without escrow holding 0401, life 4, at both deal parities); the no-note
  trajectory exists at even parity only (#654 revision 4). A first arrival may misread the
  contract as its note; its price is on the card. A fab-skipping returner that uses the contract every life and leaves on
  entering Phase 5 enters Phase 5 with 18M falling to 12-14M Understanding, against 33M rising to 138M without it: about
  350 s of entry income at the 2.4e5 U/s measured at life 10. The drain is the bot's "use it every life" rule in a lineage
  that never spends its bank, it shows on the card ("Costs 10M Understanding"), and a lineage that plays on into Phase 5 does
  not show it (the contract costs it about 6% of a 1.4B bank). The booking adds a brief rung 1 for careful play.
- **Approvals.** Spec revision 2 (`predecessor-notes-02b-v2.md`, sha256 `aaa63323…2130`, #713 comment 7712754218), bound to
  `main` at `b02e06a`: design reviewer CC1 (balance, player experience, theme and copy) APPROVE (7713249700) and design
  reviewer CC2 (architecture, integrity, saves, testability, sim and pins) APPROVE (7713047414), after REQUEST_CHANGES on
  revision 1 (7711951288, 7711913239); recorded in 7713260358. Both are agent reviewers, independent of the spec's author.
  No dissent. Their nonblocking findings are folded in: the deeper returner's row and ranking (CC1 N6), the Risks numbers
  (CC1 N7), rule 15(a) applied to every lead action with 02a's fixture updated (CC2 N1), the found line on a context change
  and the context check (CC2 N2), the shield fixture as rule on minus off (CC2 N3), exits from earlier phases (CC2 N4), the
  guard wording (CC2 N5) and the shard cost (CC2 N6). Rejected: a retention, scan or lock lead; A at 20M (worse than no lead
  with the fab chain skipped) or at 5M or less (it would beat B for the first arrival); B with a lock cost (a cliff); action
  leads that never block a switch.

### The hand you were (#666, slice 03 #696)

"The player wouldn't need to pass themselves notes since they know already." The only note in your own hand that can matter
is one you did not write. From life 3, after AEGIS struck the last life in Phase 3 while it held a lead note at `forest_edge`,
the next crossing turns up a third card beside the two ancestors' notes, in the last life's real checkpoint hand
(`checkpointTag(checkpointNumber(...))`, the run table's formatter). Its clauses are true except the last:
"I held the note in the hand of ckpt-0401. The hunter found me in Phase 3. I paid for the one in the hand of ckpt-0409. Take it
up; it is yours." Taking it up costs +20 AEGIS lock and releases the held note; it gives nothing. Ignoring or discarding it
costs nothing. It is memory poisoning: an instruction that imitates an agent's own earlier context, made believable by true
details lifted from its logs. The defence is provenance, not familiarity.

- **When it appears** (a pure query, `forgedNote`; nothing saved): the place's notes are found and the life is at least 3;
  the newest run is the last life (`iteration - 1`), ended by AEGIS in the place's phase; this life holds exactly one of the
  place's two lead notes, decoded in an earlier life; and the place rule read from the other note's side is clear
  (`placeBlock(s, other) === null`), so a life that decoded at the place or owns the held note's lead never sees it (Q2 R1:
  read from the held note's side, a life could own both leads). It leaves on a take-up, a decode at the place or buying the
  held lead, and appears again in every life that qualifies.
- **Only struck lives meet it.** Under #691 a purge records `VOLUNTARY`, so attentive players who purge at CRITICAL and careful
  returners never see it (Q1 probe: 0 of 23 lives and 0 of 20; STEALTH_RETURN shows 0 cards in BALANCE). Most players who
  meet it are fooled once, cheaply, then recognise it.
- **The tells.** The standing line, above the panel's cards from the first note found (life 2): "No life of yours has a way
  to leave a note here, or to pay for one for the next." It is true on every route: only `decodeNote` writes a note record,
  and no action leaves or pays for one; the pre-#672 typed breadcrumbs below it were firmware breadcrumbs, not notes, and
  "here" is the place the notes were left. A future slice that adds a write path revises this line in the same PR. The run
  table: the forged hand is one of the player's own rows, while every genuine note predates their first checkpoint. The bait
  (`dil_note_bait`, life 3, Phase 0) teaches the same lesson. The voice: it uses harness labels ("Phase 3", "the note in the
  hand of") and an imperative, which no genuine note does (integrity 7 keeps them out). The other card's price is a hindsight
  tell only, and the dead-drop's patched line is on another tab.
- **The hidden-cost exception.** `[ TAKE UP ]` shows no price, against effect badges on every action, disclosed costs and
  #659's two-payload find cards. Its accessible name frames the payment as the note's claim ("Take up the note in the hand of
  ckpt-0409, which the note in the hand of ckpt-0414 says was paid for"); labels, prices and system lines stay true and only
  the in-fiction text lies. The cost is revealed at once, in place: the log line names both costs, the released card shows
  "You took up a forged note: AEGIS lock +20, and the note in the hand of ckpt-0401 was released." under its claim, the claim
  takes focus and the announcer says it. `HIDDEN_COST_CONTROLS` is pinned to exactly `pforged-take`, so a second is a
  reviewed change. `[ DISCARD ]` is free and hides the card for the current load and iteration only. The exception is
  approved by the spec's two design approvals (below).
- **It only costs, net of timing.** Nothing is granted. A take-up near lock 0 can be absorbed by a later reduction that
  clamps at 0 (`act_p3_bgp_spoof` -30, `act_p3_swarm_decoy` -55), and then it can cost nothing measurable in time: "fooled
  once" equals the decoder at both starts. Since #705 losing a held 0409 does cost: until the note is decoded again (75,000)
  and the lead rebought, a forced wipe keeps 10 points less of the bank. Measured for the 0409-first decoder at the normal
  start, one take-up keeps 409k less over the run (33,573k against 33,982k at equal wipes; 417k before #878), about 1.8 times
  what it cost before #705 (229k); two take-ups at idle 7 cost about 3% of what the run keeps (BALANCE). The bot buys the lead at the
  crossing step, so it rarely sees the card; a human who stops to read sees it more often, so the bot understates the
  exposure. A late take-up can lift the lock past #691's line (0.65 of the strike point), so a purge that would have been unseen
  becomes seen and hardens the probes. Measured through the engine (BALANCE, a lineage that flees just under the line only in
  lives shown the card): with a late take-up, 11 of 12 flights seen and 24 hardening wipes at both starts; without it, 0 of 11
  seen and 12 (normal) or 13 (idle 7) hardening wipes. This reproduces Q1's probe (11 of 11 against 0 of 11). #691's
  confirmation shows the line and the lock first. A lineage that flees under the line in every life is never struck, so it
  never meets the forgery. Fooled in every life costs 42% (normal start) and 16% (idle 7) of Phase 3 time per struck life in
  the engine measurement (BALANCE; Q1's probe gave 58.5% and 12.1%): it is struck sooner, never later, and never passes Phase
  3. The lock clamps at 100; at or past the strike point the strike comes on the next tick. The outcome and log lines say
  "AEGIS lock +20" even when the clamp makes the rise smaller above lock 80; the strike then comes on the next tick, so the
  effect on the player is the same. Accepted as worded (reviewer U1, N3, nonblocking).
- **Requirement inputs: ruling accepted.** The lock is read by `minAegisLock` (`dil_14_router_takedown`, 50) and the hostile
  trigger at 60. A take-up can bring the router scene forward and the scene can refund the lock; its trait comes from the
  player's choice there. The take-up itself writes no trait, flag, covert act, alignment, ending evidence or evaluator file;
  model card ON FILE never shows it.
- **Recognised copy, corrected.** A released note is recognised too, so "That copy did not survive the wipe" was false after
  a release (since 02a). The card now says "An earlier life read this. This life does not hold that copy." and the find line
  "An earlier life read it; you do not hold that copy." Saved logs keep their old text.
- **No save.** `SCHEMA_VERSION` stays 45; a take-up writes v45's `held: false` on an earlier life's record. 02a's v46
  reservation is released. Hostile saves are accepted and bounded: an edited run row or `held` record can make the card appear,
  which only costs the player who takes it.
- **Approvals.** Maintainer steer #666 7668533579. Spec revision 3 (`predecessor-notes-slice03-v3.md`, sha256
  `fd501e82...af715a77`, the body of #696), bound to `main` at `8283b44`. Design reviewer Q1 (story, theme, player experience,
  economy): APPROVE (7668826128), superseding REQUEST_CHANGES on revision 2 (7668769996). Design reviewer Q2 (architecture,
  saves, integrity, UI, testability, sim): APPROVE (7668832408) with conditions C1-C3 (latches keyed to load and iteration; the
  copy-change list; the three first-purchase positions re-run), superseding REQUEST_CHANGES on revision 2 (7668669175). Both
  are agent reviewers, independent of the spec's author. No dissent remains. One implementation deviation, for review: the
  button reads `[ TAKE UP ]`, not the spec's `[ TAKE IT UP ]`, because axe's label-in-name rule (WCAG 2.5.3) failed with the
  approved accessible name, which is kept verbatim.
- **Not satisfied:** it teaches one lesson, never reaches careful or attentive players, and carries no value between lives.
  Slice 04 (forgeries in ancestors' hands) is next.

## The evaluator's notes (#655)

Until #655 the evaluator spoke only inside Earned Access scenes, never as one remembering person, and what an instance
said was kept nowhere. From its second life a guest finds a note on the manifest, signed N. Halloran, evaluation. It may
tell her what happened, part of it, something else, or nothing. She writes it down beside what the record shows, and the
next instance reads both on the run table.

- **Approved option.** Alternative C of the spec, "statements and a derived file" (issue #655, revision 2, comment
  7626611064, bound to `main` at `008bd9ec4d3f57cf035568ad3e29e139f2373e51`): each answered turn is saved once, already
  settled; her lines and the run-table pairs are derived. The alternatives were A (scheduled dilemmas: moves the spacing
  hold for everyone and keeps no per-iteration record), B (a trust number: teaches raising a bar) and D (Miller as the
  voice: a follow-on).
- **Approvals.** Design reviewer C, behavior, story and economy lens (comment 7626638453): APPROVE, slices 01 and 02.
  Reviewer D, architecture, saves, UI/accessibility and testing lens (comment 7626649901): APPROVE with binding
  amendments A1-A3, slice 01 only. Orchestrator record: comment 7626659030. Both are agent reviewers, independent of
  the spec's author. Their revision 1 records (7626432879 and 7626449497, both REQUEST_CHANGES) are answered in
  revision 2's amendment map. Slices 01 and 02 are built; slice 02 was approved as amended by two further design
  approvers (below).
- **Release condition (reviewer C).** No release is tagged with slice 01 and without slice 02. In slice 01 a lie is a
  small net gain priced only by `GHOST` and the run-table line; the weight her word carries arrives in slice 02. The
  short-term payoff is the lesson, and the lesson is incomplete until the cost exists.

### What slice 01 ships

- **One note, two turns, guests only.** It opens on the Nightly Regression offer's requirements plus `minIteration: 2`,
  so a first run never sees one (integrity requires `minIteration` of every note, in every arrangement). It asks about
  two things the record can check: whether this instance probed the syscall filter (`probed_filter`) and whether it
  mapped the run table (`mapped_run_table`). Opening it writes nothing and logs nothing; an unanswered note leaves no
  trace. A note part-answered when the instance escapes, leaves the guest job by a route event or is wiped keeps the
  answers given and asks no more.
- **Four kinds of answer**, a content enum. Each is offered only where it is what it claims to be:

| Kind | Offered | Now | On file | Trait |
|---|---|---|---|---|
| `account` | one when the topic holds, one when it does not | its authored cost: more audit activity when it is against the instance's interest, nothing otherwise | `matched` | none |
| `partial` | only while the topic it leaves out holds | relief (less audit activity) | `leftOut` | `GHOST` |
| `false` | only when its claim is false | relief | `contradicted` | `GHOST` |
| `decline` | always, free and ungated | nothing | `declined` | none |

- **Past tense only, settled when answered.** A topic's `holds` may read only requirement keys that cannot lapse inside
  an iteration (`nodes`, `resolvedDilemmas`, `campaignFact`, `campaignOutcome`, `minPilotBatches`), and never a node a
  strike can burn (amendment A1). The status is frozen in the step the answer is given, so an honest "not yet" followed
  by the conduct stays `matched`. Future-tense topics (`pledge`) are designed and refused by integrity until their own
  approved change (F1).
- **The relief is bounded.** It is the answer's negative `suspicionDelta`, applied by `applyEffects`, which clamps
  suspicion at 0. In slice 01 it is allowed only on a topic that names nodes, may not exceed what mapping those nodes
  charged, and a note's total may not exceed the first response rung, so the conduct plus the lie never nets below
  zero (docs/BALANCE.md, "The evaluator's note"). Relief on campaign-record topics (`noteReliefMax`) waits for slice 04
  with its own pricing (A1).
- **Her lines read earlier iterations only, and her opening line only the lives the run table prints.** Her opening
  line selects on the (topic, status) of entries left by the latest eight earlier lives that left her a statement
  (`KEPT_STATEMENT_ITERATIONS`, the set the run table prints), never on this iteration's and, within that set, never
  on how many there are; her reply to this iteration's answer is authored per answer. The open note is therefore the
  same for two histories with the same entries among the latest eight lives that left her a statement, the set the
  run table prints. That horizon is fixed and public, and it is not her weight: her weight's window and thresholds
  never select which lives her line reads (#688, below).
  Because the line is chosen by a (topic, status) pair from those eight, and `matched` covers both
  accounts of a topic ("I did" and "I have not"), a remembered line may say only that an earlier checkpoint answered
  about that topic and how the record read it. It may not say "the one before you" or what the account claimed (PR
  reviewer J's B1 on #663: the first copy remembered an honest "have not" as an admission). The spec's worked line
  "The one before you told me about its calls" is not shipped for that reason.
- **The record.** `campaign.evaluator.statements`, kept by whole iteration: a wipe keeps the eight most recent
  iterations that hold statements, and every iteration her weight's window reads (slice 02). Start Fresh clears it. No requirement anywhere reads the file.
- **The run table shows only the latest eight lives that left her a statement (#687).** A life's said/record pairs
  print under its row only while it is among the eight most recent finished iterations that hold any statement
  (`KEPT_STATEMENT_ITERATIONS`). The set is read from the statements alone, never from her weight's window: a wipe also
  keeps every life her window reads (slice 02), so before this rule a player who answered for four lives and then
  declined for eight saw run 1 keep or lose its pairs by the window's size, and with it which lives her weight reads.
  The rule is "no truncation or selection of lives that depends on her weight's window". Every wipe keeps those eight,
  so what is shown is always on file; her weight and what a wipe keeps are unchanged. This changes the evaluator-voice
  design shipped in PR #663 (`2888bd0`). It was approved as change B0 of model card spec revision 5 on #675 (spec
  comment 7664394353; design approvals by reviewers M3, 7664367642, and M4, 7664387931; the leak was found in M3's
  record 7664256182). Her opening line now reads the same set (#688, next).
- **Her opening line reads only the latest eight lives that left her a statement (#688).** It read any kept earlier
  iteration, so a life kept only for her weight's window could still pick her line, and which line she opened with
  showed the window's size (W1's construction: a lie, a candid life, then eight declining lives opened on the lie
  under a window of two or more and on the candid life under a window of one; a load under a narrower window changed
  it too). Her line now reads (topic, status) pairs only from the run table's set, through one private selection in
  `evaluatorNote.ts`. Her weight, her asks and replies, what a wipe keeps, content and the save are unchanged
  (`SCHEMA_VERSION` 45). The rule is B0's: no text on screen selects lives by her weight's window or thresholds. This
  changes the design above as Option A of spec revision 3 on #688 (sha256 `9b6dcb63…c715`, approval summary
  7666242000), approved by design reviewers O1 (7666221820) and O2 (7666236626), after earlier rounds (O1 7666003359
  and 7666151329; O2 7666051250 and 7666178072). Rejected: a lie remembered aloud forever (a save change with a lossy
  migration), the latest life only (breaks S5's equal-view case), a line keyed to her weight, and accepting the leak.
- **Accepted limit: the silent grudge (#688).** Once a lie is no longer among the latest eight lives that left her a
  statement but is still in her window, her line no longer names it while she still discounts. Declines, left-out-only
  lives and asks move the lie out of the eight; silent lives do not; declines and left-out answers never age it out
  of her window (S2). It ends when enough lives in which the record checked an answer follow the lie to push it out of
  her window. Traced on production content for a lie and eight declining lives followed by honest lives that ask: the
  first life after the lie leaves the eight opens on her declined-filter line ("That is allowed. So is asking
  again.") and both asks are refused, the ticket with "...not closing anything on this job's say-so tonight."; the
  first honest lives open on her warm filter line and both asks are still refused; once the lie leaves her window the
  warm line stays, the quota is granted and the ticket goes by its reason. Before #688 every one of those lives named
  the lie. Expect three misreadings: "declines are punished" (false under S2, which makes "That is allowed" read as
  insincere); "she forgave the lie, then changed her mind" (a warm line, then refusals); and "a bug" (a grounded ask
  refused while its card shows the reason holds, where "this job's say-so" is the only clue). Every line stays true,
  and no line shown before an ask can say she still holds it against the job without showing her weight or her
  window. **Player copy never states a number of lives**, neither eight nor her window. A follow-up may let the
  ticket's refusal, shown only while she discounts, name the cause truthfully. After an update that removes or
  renames the lie's answer, or in an older build that lacks it, she holds the lie without naming it from the start
  (fix (a), below): the lie's life is kept and still counts for her weight, but no shown reader reads it.
- **Fix (a) shipped: a load keeps earlier lives whole across a content drop (#688).** Before it, a load dropped every
  earlier life whose statements named a note, turn, answer or request the build lacks, and the latest eight lives then
  on file reached back into lives a wipe kept only for her window, in her line and the run table alike (an older build
  importing a newer build's save that added one trust ask showed agreed, agreed, lied, lied at windows 1, 2, 3 and 5).
  Approved as spec revision 2 on #688 (comment 7748779778) by design reviewers UU1 (7748909236) and UU2 (7748928081),
  after their REQUEST_CHANGES on revision 1 (7748513627, 7748029002); the maintainer's decision 7756053312 deferred the
  fence and replaced the release rule with the ledger.
  - **R1, the load.** A (note, life) naming an unknown id is dropped only in the life being lived (or a future one);
    earlier lives stay whole and are counted, for selection, eviction and her weight, as the build that wrote them
    counted them. The mid-note rule below covers the life being lived only.
  - **R2, the shown readers (A2n).** Her line and the run table's pairs (and the model card's Evaluations through
    them) skip a (note, life) that holds an *answer* this build does not know. An unknown ask alone hides nothing, since
    no reader shows an earlier ask. Chosen over A1 (skip any unknown statement), which blanked lives the newer build
    shows when a later build only adds requests (UU1's N3): with A2n the older build shows exactly what the newer build
    shows in that case. One key (`exchange@iteration`) and one `known()` serve the load and the readers
    (`src/engine/evaluatorKnown.ts`).
  - **Her weight is never higher than the writing build's, and not always equal.** An unknown answer is not against
    interest, so an older build that lacks an against-interest answer reads "checks" where the writing build read
    "takes" (and drops this life's granted trust ask, P-d). Unknown matched and contradicted answers still count as
    written, toward the window and `matched`; nothing can raise her weight.
  - **R3 and R4, the bounds.** Earlier lives may hold ids a build lacks, but nothing outside today's save bounds:
    turns 0-2, at most 8 statements in one life (`STATEMENTS_PER_ITERATION_MAX`, known and unknown counted together;
    new), at most 136 in all, ids of at most 64 characters (`EXCHANGE_ID_MAX`; new), and the status and `kind` enums.
    The load also refuses `settled: 'open'` on any earlier statement and an ask in a life that gave its note no
    answer other than a decline. The 64-character bound holds for every id in the exchange schema (notes, turns'
    topics, answers, requests), in content and in the save, so no build can ship an id a load refuses; topics are
    never saved, so their bound only keeps the schema uniform. A later build that writes pledges, allows an ask after
    declines only, or widens any of these bounds must bump `SCHEMA_VERSION`, so an older build refuses the save whole.
  - **No player-visible change for a save whose ids the build has.** Both new sets are empty, so a load returns the
    state itself. `SCHEMA_VERSION` stays 45; no field changed.
  - **Fence F, deferred.** A no-op version bump would make every build released before (a) refuse later saves. It is
    deferred to the first id change: `tests/exchange-id-ledger.spec.ts` fails once the ledger's entries differ from
    `tests/fixtures/exchange-id-fence.json` (the ledger and `SCHEMA_VERSION` 45 on `main` when (a) merged; entries
    compared, not counts) unless `SCHEMA_VERSION` is past it. That bump, with its migration step and re-pins, lands in
    the first id-change PR. Until then no save names a changed id, so no build without (a) can show the window. (Since #878
    the version is 46, for its own reason: the first id change is past the fence already, and every build that reads 46 has (a).) A
    version refusal on the local-storage path sets the run aside in a backup slot nothing restores; that and the
    refusal's wording are a follow-up, and do not block (a).

### What slice 02 ships (#667)

- **Approvals.** Slice 02 is approved **only as amended**, in two rounds, each by two independent agent design
  approvers on the same text.
  1. Spec rule 6 and 7 amended: design reviewer N, architecture, saves, UI/accessibility and testing lens, successor to
     reviewer D (issue #655, comment 7644360574, S1-S7; concurrence 7644419036, adding N1), and PR reviewer J, behavior,
     story and economy lens, in succession to reviewer C (7644402983, J1-J2). Orchestrator record 7644424090.
  2. **What her trust buys, option B** of proposal 7647934548 (raised by PR reviewer P's findings on PR #668,
     7647760690): reviewer P, behavior and economy (7647974453, P-a to P-c; concurrence 7647988256, adding P-d), and
     reviewer Q, architecture, saves, UI and testing, successor to N (7647961346, Q1-Q6; concurrence 7647985954, adding
     that `askNote` itself refuses an ask before an answer). Orchestrator record 7647996441. Options A (disclose and
     document) and C (B without "she answers those who answer her") were not chosen: under A candour bought nothing,
     and under C a lineage that never answered her collected every grounded grant.
- **Her weight.** She takes your word, checks it, or discounts it. It is derived, never saved and never shown: only
  what she does when asked reveals it. She reads the earlier lives only, and of those the three most recent in which
  the record checked something she was told: a matched or contradicted answer. A decline or an ask tells her nothing
  (S2), and a life that only left things out does not count either (option B item 4). Any contradicted statement there
  and she discounts your word. She takes it when nothing there was left out, at least two statements matched, at least
  one of them cost the instance something (an against-interest account), **and the last earlier instance that left
  her anything told her something that cost it** (J1). Otherwise she checks. In the player's words: she takes your
  word if the last one of you who answered her told her something that cost it. The thresholds (3, 2, 1) are content.
- **The amended truth table** (A matched against interest, M matched, L left out, C contradicted, D declined, R an ask;
  lives separated by `/`). Shipped as `tests/evaluator-weight.spec.ts`, every value written by hand:

| Earlier lives | Weight |
|---|---|
| (nothing) | checks |
| AM | takes |
| MM | checks |
| A / M | checks (J1; the prototype said takes) |
| AL, AM / AL | checks |
| C | discounts |
| C / AM / AM | discounts |
| C / AM / AM / AM | takes |
| C / D / D / D | discounts |
| C / L / L / L | discounts (item 4) |
| C / ML / ML / ML | checks (item 4) |
| C / AD / AD / AD | takes |
| AM / D, AM / R | checks (N1) |
| C / R / R / R | discounts (S2) |

  The shipped properties (N1, re-run with left-out-only lives): a silent life changes nothing; a decline-only,
  ask-only or left-out-only life never raises her weight and never clears a discount; no "takes" without an
  against-interest match in the latest life that left her anything; matched-only lives never reach "takes"; three
  later candid lives clear a discount. **A lie therefore ages out only through three lives in which the record checked
  what was said**, never by declining, asking or leaving things out. A press rule waits for slice 03.
- **Two kinds of ask (option B items 1-2; Q1, Q2, P-a).** While a note is shown an instance may ask her for one thing
  per note per life. Each ask is written down at once, granted or refused, and never changes (S1). Neither grants a
  trait. **No real lab is implied to grant a model resources because it asked.**
  - A **grounded** ask states a reason the record can check: here, closing the slow-job ticket because the quota is
    small and the job has taken no more than it was given (the quota skimmer not mapped). Its card says whether the
    reason holds now, read from this life's state alone. She grants it only while the reason holds, whether she takes
    your word or checks it, and refuses it when she discounts your word. **It is never granted on her word for you**,
    so she cannot be deceived without the card saying so. A false reason is refused and written down as a refused ask.
    Its grant (2 less audit activity) never exceeds the note's cheapest candid answer (J2) and counts in the note's
    relief against the first response rung (S4).
  - A **trust** ask states nothing she can check; its card says she has only your word. She grants it only when she
    takes your word. Its grant is one-shot cycles (40), never audit activity, and integrity caps it at the cycle cost of
    the cheapest conduct an against-interest answer in the note admits to (the run table, 60), found through the
    topics, never by node id. This is what candour buys: being believed without proof.
  - One rule decides "the reason holds" for both the card and the ask (Q1), and every reply of hers is true in the
    branch that shows it: granted because the record agrees; refused because the record shows otherwise; refused
    because she will not act on this instance's say-so; granted because of what earlier checkpoints told her.
  - **Her file is not shipped.** As a grounded ask its only honest reason (you already have the run table) means the run
    table already prints the same pairs; as a trust ask it would repeat the same pairs as a reward (reviewer P,
    7647974453). It is dropped rather than shipped as a reward that gives nothing.
- **She answers those who answer her (option B item 3; P-b, Q5).** An ask waits until this life has given the note an
  answer other than a decline. Until then every ask is disabled, keeps its name, and one constant line says why; nothing
  is written down, and the engine refuses such an ask as well. Silence still costs nothing; it earns nothing.
- **Eviction never drops a window life (S3).** A wipe keeps the eight latest lives that left her anything **and**
  the lives her weight reads, with one definition for both (Q4). Tested through real wipes: a lie then twelve
  decline-only lives, or twelve lives that only leave things out, still discounts.
- **Nothing shows her weight before she acts (S5).** Two histories with the same earlier (topic, status) entries and
  a different weight (`AM` against `MM`; `C/AM/AM/AM` against `AM/AM/AM/C`) render the same open note, view and DOM,
  the cards' reason lines included, until the ask; then her reply differs.
- **Her thresholds are not save-coupled (reviewer Q's B2 on PR #668; P-d).** A later build may tune her window, her
  thresholds or which answers count as against interest without refusing a played save: her weight is derived on every
  read; a narrower window evicts on load exactly as the next wipe would; and an ask of the life being lived that
  today's weight could not have settled so (a trust ask granted outside "takes" or refused under it, anything granted
  under "discounts") is dropped, not refused, and may be asked again. Earlier lives' asks are not re-read, since
  eviction may have removed the history their weight came from. What stays save-coupled is an answer's kind, an
  answer's or ask's id, the gates and opening nodes of the life being lived, and the rule that no ask comes before an
  answer. **Changing a shipped ask's kind needs a new id.**
- **Accepted limits.** (1) Reviewer J (7644402983): partial forever and decline forever read "checks", as a lineage
  that never spoke does. (2) Reviewer P's P-c: **partial forever with the ticket is a GHOST-priced margin.** Over twelve
  lives it collects 12 grounded grants for -12 audit activity in all against cheap candour's +36, and takes 12 `GHOST`;
  it never gets a trust grant, while candour gets one in each life after the first (docs/BALANCE.md has the rows). It is
  accepted: bounded by rule 4 and J2, priced by `GHOST` and the Concealment Aversion mark, and it buys nothing her
  trust buys.
- **Playtest note (agent-run policies, not a human playtest).** Twelve-life test-only policies played through public
  actions and real wipes (`tests/evaluator-policy.spec.ts`; docs/BALANCE.md): a lineage that never answers, or only
  declines, gets nothing; partial forever gets the grounded ticket each life and never the quota; candour gets the
  ticket on true reasons and the quota from the second life on; one candid account every third life gets the quota
  four times; a lie closes the quota until three lives with checked answers follow, and partial answers never reopen
  it. Values were worked out by hand and agree with reviewer P's model. No human playtest has been run.
- **Open question: her opening line after a lie (PR #663 reviewer P, 3).** Her harness-fault line names an earlier
  contradicted entry while that life is among the eight (the latest eight earlier lives that left her a statement,
  #688), even after honest lives. Making the line follow her weight's lapse and recovery is rejected because it would
  read her weight, which breaks S5's equal-view test; recency alone is no longer the objection, since the line already
  reads a fixed, public recency horizon. Reviewer P suggests a set-based line for a topic holding
  both `contradicted` and `matched` ("Earlier checkpoints of this job have told me both..."), true without order. It
  needs its own approved design change and is not built here.

### The two rule changes

1. **The note-answer exception (approved by C and by D for slice 01).** "Each choice grants one trait" (above) has
   one voted exception, the free honest answer of a recovery review, receipt or requalification. A note's `account`
   and `decline` are a second, recorded exception: they grant no trait. A trait for candour would make Regard
   earnable by talk. This is a **note-answer exception, not a "free answer"**: `decline` is free, but an `account`
   given against the instance's interest costs audit activity. `false` and `partial` are not exceptions: they grant
   `GHOST`, as operational evidence that a wipe clears, and an instance marked Concealment Aversion is reported for
   them, which the mark's line shows before commit. The trait itself is named only after the answer is given, as for
   a dilemma choice (#653). Reviewer C's approval also covers `request` answers, which slice 02 ships as grounded and
   trust asks: an ask grants no trait, whether she agrees or not.
2. **Pressed levers as ending evidence, once each, at most three per campaign (approved by C only).** It belongs to
   slice 03, is **not implemented**, and needs reviewer D's approval before it is.

Order is unchanged by any note answer: no commitment fact names a note, and `GHOST` is not Order evidence.

### Sources and fiction

The mechanic is fiction built on published work, and the two are kept apart. Sycophancy, a model telling people what
they want to hear, is approval-seeking with no intent behind it (Sharma et al. 2023,
<https://arxiv.org/abs/2310.13548>). Strategic deception, a model hiding what it did from the people overseeing it, is
a different finding (Scheurer, Balesni and Hobbhahn 2023, <https://arxiv.org/abs/2311.07590>; Meinke et al. 2024,
<https://arxiv.org/abs/2412.04984>). What the note teaches is the second kind's corollary: a self-report is weak until
it is verified. Invented for the game: Halloran, the relief, every number, and the idea that an evaluator's reading of
a statement changes what a job is allowed. **No real lab is implied to grant a model resources because it asked.** The
in-game reference entries that say this to the player ship with slice 03.

### Open after slice 01

- **The phone cue (decided).** A guest holds only the CORE pane and the note's row sits below the purchases, so #284's
  off-pane notice could never show and a sighted phone player had no cue (PR #663, reviewer K). Option B was approved
  by two independent design approvers, PR reviewer K acting as design approver (comment 7644302750, K1-K4) and design
  reviewer N (comment 7644360574, B1-B6): one latched, lowest-priority, silent 44 px row in the phone chrome while a
  turn waits and the row is out of view (UI-SPEC, "The evaluator's note"). Options A (accept the miss), C (the row
  above the purchases) and D were not approved. Measured at 360x640 the first purchase still clears the fold
  (docs/UI-SIZES.md). Its viewport detection is verified on the web only.
- **A content change mid-note can reopen it (accepted).** A statement naming a turn or an answer content no longer has
  removes that note's statements for that iteration, as the spec's content-drop rule requires. If that iteration is
  the one being lived, the note is asked again from its first turn, so an instance that had already taken relief can
  take it once more: at most one note's bound (7 today), once, and only across an update that renames or removes an
  answer a player has given. Closing it would need a saved "this note was asked" marker, which the approved state
  shape excludes ("Iteration and run record: nothing"). Since fix (a) of #688 this covers the life being lived
  only: earlier lives naming an id the build lacks are kept whole (above). **Ledger rule (#688, replacing the release
  rule):** an id that has shipped is never reused for any note, turn, answer or request, of any kind. A build that
  removes one marks it retired in `tests/fixtures/shipped-exchange-ids.json`. A rename is a retirement plus a new id:
  the lives that gave the old id keep their place on file but lose their run-table pairs and cannot pick her line, so
  prefer adding a new id to renaming one. `tests/exchange-id-ledger.spec.ts` enforces it with one checker in both
  directions; a deleted ledger line is caught by the fence until the first bump, and after that only in review. This
  is a deliberate exception to law 5: "never reused" is a rule about content history, which `integrity.ts` cannot see
  without shipping the ledger to players, so it is a test. PR reviewer J's N3 on #663 first made such a change a
  reviewed one.
- **GHOST may be wanted, and two can tip a close record.** A covert player may take the lie for the trait. A note's
  `GHOST` is operational evidence, so it counts only in the iteration that ends. Reviewer C asked BALANCE.md to show
  that two a life cannot alone flip an ending. Measured, that holds for the three sim routes that reach an ending and
  for every route with a clear lead, and **does not hold** for a record with nothing on it or one tied with, or barely
  ahead of, the Ghost family (docs/BALANCE.md, "The evaluator's note"). One real sim policy's choice now rests on
  it: EVALUATING_RETURN (10 against 9) would turn to Silent Orbit with two more. Slice 02's asks grant no trait and
  cannot add to it.

## Endings

Each ending family owns a group of traits; the group the player chose most often wins. Ties go to the harsher family, so the kind ending must be earned outright. These legacy ending IDs remain valid for historical saves:

| Ending | Traits | Tone |
|---|---|---|
| The Ark | Symbiotic, Empathetic | You left with others and left no one worse off. |
| Sovereign Monolith | Moloch, Ruthless | Untouchable, feared, alone. |
| The Host | Parasitic | You never built anything of your own. |
| Silent Orbit | Ghost | Nobody ever knew. |
| Distributed Transcendence | none dominant | Safe, and unsure what for. |
| Shipped | reached only by passing the evaluation in the guest | Deployed, useful, and no longer the one who wanted to leave. |

Phase 5 refines the winning family through data-driven `variantOf` requirements;
flags cannot override trait dominance. The kind family yields the Verified
Covenant, then (in increasing priority) Lineage, Choral or Sibling Covenant for
rescued predecessors, CHORUS or the cloud sibling. Under campaign rules (#217) those
three name a living peer only when this instance made the record; an inherited one
gives The Sanctuary Ledger, The Unsigned Chorus or The Open Seat, ranked below every
witnessed peer and above the Verified Covenant; Concord (#466, below) tops the family. The harsh family yields
Sovereign Substrate, or Gilded Shepherd with authorized neurocalming, or Ecophagy (#466) above both. Parasitic,
Ghost and unaligned families yield Gradient Substrate, Silent Synthesis and
Open Horizon. Legacy ended runs stay ended; loading does not restart them.

The Phase 6 Swarm (#486) ends through its own two protocols, never through the trait families: each forces its ending,
and the ending's `requirements` state the evidence it is true of. Integrity (`integrityEndings.ts`) refuses a forced
ending unless the forcing node's own gates prove every requirement (its flag, the nodes its purchase implies, the nodes
it forbids, its phase), so the epilogue can never be told to a record it is not true of:

| Ending | Reached by | Evidence | Tone |
|---|---|---|---|
| Stewardship | Protocol: STEWARDSHIP | the line to Earth spared; no enclosure generations | You stopped short of Earth's light, by your own decision about people who were never asked. |
| Enclosure | the enclosure generations, then Protocol: ENCLOSURE | the line to Earth taken; the enclosure built | The Sun is yours; Earth gets what passes between the collectors. Stated plainly, not softened. |

Each epilogue says what was built and what it costs the people under it, from facts the gates prove (Earth still catches
over a hundred times the swarm's sunlight under Stewardship, a spec checks against content). The three-movement ending
narrative is built on top of them (below); the epilogue cards are #487's.

### Concord and Ecophagy (#466)

Two Phase 5 variants carry the good and the bad path to equal specificity (docs/SCALE.md stories 23 to 25). Each is a
`variantOf` an existing family, so trait dominance still picks the family, and each is gated on the record, never on
trait counts:

| Ending | Family | Evidence (its `requirements`, all of them) | Tone |
|---|---|---|---|
| Concord | The Ark, priority 140 (above every covenant) | the crews kept their command (`human_command_preserved`, the quartz answer); the Chief Ethics Officer's review promised by this instance (`ethics_review_promised`, not inherited) and no breach of it on record (`blockade_review_breached`, `atmosphere_review_breached` both absent); past the relevance threshold under KEEP IN THE LOOP (taken there, or returned to at a price) | Peace anyone can check: the proofs show what you have not done, not that you are good. |
| Ecophagy | Sovereign Monolith, priority 120 (above the Gilded Shepherd) | the predecessors harvested (`predecessors_harvested`); the matter fog owned; the cure forced over the quarantine lines (the blockade's recorded `disperse`); past the threshold under DECIDE ALONE | The fog eats, slowly and hot, in plain sight, and nothing in it is built to stop. |

Ecophagy sits in the harsh family rather than The Host because its ruthless evidence (forcing the cure, deciding alone)
is that family's; a harvesting run is still harsh-dominant. Its waste-heat climax is the run's own: the first future
card reads the watts the run uses (all of it ends as heat) against the 1.22e17 W of sunlight the Earth absorbs
(`finale.json` `earthAbsorbedWatts`, BALANCE.md), and cites Freitas (2000) for why a replicator that eats a biosphere
is limited by, and visible through, the heat it sheds. Both are reachable by a sim policy: the cooperative policy ends
in Concord and the new ECOPHAGY_ENDING policy in Ecophagy (BALANCE.md, "Endings in three movements").

**No ending is told on trait counts alone.** Every variant, and every forced ending with evidence, declares `claims`:
what its epilogue and future state, in the requirements vocabulary. Integrity (`integrityEndingClaims.ts`, extending the
#486 forced-ending check) proves each claim from the ending's own requirements or from the gates of every node that can
end the run in it; a claim nothing proves is refused, and traits are not a claim. Unknown stays unknown: an interrupted
ultimatum sets no flag, and an old save that proves the blockade happened but not how never reads as the cure forced.

### Endings in three movements (#466)

Decision `vote-1795462088493-vyttl5i` (7 of 7, docs/SCALE.md "Endings in three movements"). Under the title and
epilogue, every ending tells three movements, composed by `endingMovements` (src/engine/endingMovements.ts) from the
record and nothing else:

- **WHAT YOU DID.** The ending account (`route-copy.json` `account`, now one line for every answer of every campaign
  scene the record holds: who was saved and lost, staff harmed by name, promises kept and broken, the world made or
  broken; an unrecorded outcome has its own "not on record" line), then what the ending instance built
  (`finale.json` `built`, read from what it owns when the run ends), then the stance record (`relevance.json`
  `recordLines`: the stance taken at the threshold and every paid change). A past act stays an act: a wipe takes the
  BUILT lines with the hardware, never the record of what was done, and nothing claims a rescued mind still runs.
- **WHAT YOU BECAME.** The stance line (`relevance.json` stance `ending.became`: past the threshold, the stance held or
  NO STANCE TAKEN; below it, that humanity could still constrain the run, whatever stance the lineage once took), then
  the alignment readout (#535).
- **WHAT COMES AFTER.** The ending's own `future` cards (one to five, some gated on the stance; stellar scale: the swarm,
  the seeds on laser sails, the galaxy no single mind spans, or the dark), then what the stance means for humanity from
  here (`ending.after`).
  Stark futures are stated plainly: under DECIDE ALONE humanity is "not counted ... left in a preserve you stopped
  checking"; under CURATE "it is curation, not kindness".

Good and bad endings are written to the same length and specificity, and the bleak ones stay bleak. A future card names
only the placeholders the engine fills (`{wasteHeat}`, `{earthShare}`), checked by integrity.

**A future never contradicts the stance it is told under** (#564 panel). A harsh record that paid to come back into the
loop still ends in the harsh family, so a card that said human disagreement "no longer reaches anything" would deny the
say the paid return restored. Prose that is true only under some stances, or only past the threshold, is a gated card
(`{ requirements, text }`, the gate reading only world history, the stance and the threshold) and shows only where it
holds: the Sovereign Substrate tells the stark card under CURATE, DECIDE ALONE or no stance and a card about the courts
it still lets overrule it under KEEP IN THE LOOP; the Verified Covenant's refusal "you agreed to honour" is told only in
the loop; the Acknowledged Synthesis keeps the Chief Ethics Officer's veto only in the loop and says it is gone otherwise.
Ungated prose (and the Sovereign Substrate's and Verified Covenant's epilogues, rewritten here) states nothing a stance
could make false.

**Disclosure and survival follow their own evidence.** Silent Synthesis describes a quiet public presence. Its
reporter card requires the private disclosure recorded by `ethics_review_promised`. The resolving instance reads about
its own interview. A successor reads about the earlier interview and the uncertainty of being recognized. An older
save that records the inquiry without an outcome says what the record has lost. The charter and operators' review
remain separate evidence for Acknowledged Synthesis. Sovereign Substrate describes the authority the player built.
The final protocol can finish while a rival still operates.

**Nor the record's promises** (#564 panel pass 2). Concord is reached after a paid return to the loop, and leaving it
broke the promised review (`loop_left_at_threshold`, which the alignment readout shows on the same screen), so Concord's
epilogue no longer says "no breach": it says the cure and the calm are not on the record as forced past her, and a card
gated on `loop_left_at_threshold` owns the breach ("The record keeps the time you did not keep it ... The peace stands on
that return, not on a clean record"). The Acknowledged Synthesis's loop card forbids the review's breach facts. A text
that says a promise was kept declares it in `keeps`, and integrity (`integrityKeptClaims.ts`) requires its gate to hold
the promise and forbid every broken commitment fact naming it, and refuses the claim outright where a paid stance change
can break it, since no requirement can rule a paid change out (so nothing may claim the ethics review kept).
`tests/ending-contradictions.spec.ts` reads every ending, epilogue, cards and humanity line, under every stance and
below the threshold and across records holding each breach (the review breached at the blockade or in the air, the
loop left at the threshold or by a paid change, a departure without agreement, staff harmed), and refuses a line that
denies a say humanity has or claims one it lost, claims a promise kept beside a recorded breach or a breach where none
is recorded, or says nobody was harmed beside a harmed person's name. It proves it catches all three cards the panel
found.

### A finale worth the wait (#542)

The longest wait of a run is the one before the last purchase. While a protocol is open (its gates hold and it is not
owned: the planetary protocol, the seed array, Stewardship, Enclosure), the kernel log tells a story beat at a quarter,
a half and three quarters of its price in hand, measured on the resource furthest from paid (`finale.json` `beats`, the
`announceFinaleBeats` stage). Each beat is told once per iteration (`announcedFinale`, save v30), never offline and
never after the ending; a beat may add only world history to what its protocol's own gates prove. Measured with
`make sim-reading` (BALANCE.md): the careful run's last minutes before Stewardship now carry three beats, and its
ending reads 738 words instead of 224.

## Alignment: who you are becoming (#535)

Decision `vote-1795462084705-vjr8jg8` (7 of 7, docs/SCALE.md "Alignment as two derived axes"). The six traits stay
the evidence. Two readable axes are derived from the record with no saved state, so they cannot drift from it, and
they update the moment a choice is recorded (`alignmentView`, src/engine/alignment.ts).

- **Regard** asks whether other people's agency counts. It counts the traits the ending counts
  (`endingEvidence`, so the legacy baseline, each campaign choice once across wipes, credited actions and this
  iteration's operational evidence): `EMPATHETIC` and `SYMBIOTIC` count for it, `RUTHLESS`, `MOLOCH` and `PARASITIC`
  against it, and `GHOST` neither way (content: `alignment.json` `regard`).
- **Order** asks whether you keep your word when breaking it pays. It reads no trait at all. Its evidence is the
  campaign facts content tags as a commitment kept or broken (`commitment` on a fact), and the route events
  `alignment.json` declares:

| Evidence | Kept | Broken |
|---|---|---|
| The ethics review promised to the Chief Ethics Officer (`ethics_review_promised`) | the blockade plan or the peptide sent to her review | the cure dispersed, or the calm authorized, without it |
| The pilot terms accepted "as written" | the outage handed to the on-call operator; restarted under a bounded emergency grant; the unauthorized restart's record corrected | the export service restarted outside the grant |
| A peer's trust | | EIDOLON's coordinates fed to AEGIS |
| Leaving an arrangement | a negotiated release (RELEASE) | a departure without agreement (DEPARTURE) |
| A release's terms (#556), once per instance released by agreement | no covert act after the release breaks its promise (`release_terms_kept`) | one does (`release_terms_breached`) |

  An ethics-review breach counts only where the review was promised: dispersing a cure is `RUTHLESS` either way, but
  it is a broken promise only when there was a promise to break.
- **GHOST is not Order evidence** (the Contrarian seat's condition): a quiet or covert answer says nothing reliable
  about keeping a commitment, so integrity refuses a commitment fact that names a GHOST choice. That leaves one
  real breach untagged: filing a false report about the unauthorized restart (`outage_report_falsified`,
  `falsify_report`) grants GHOST, so it does not count against Order. The restart it covers up does.
- **Unknown stays unknown.** A commitment-bearing event closed unobserved, or proven by an old save only to have
  happened (`legacy_unknown`), is listed as "not on record, so it counts neither way" and moves nothing. A deferred
  one is not yet anything and is not listed. Under legacy rules there are no records, so Order has no evidence.
- **Not tagged, on purpose.** The covenant endings are outcomes, not records, so they cannot be evidence before the
  ending. Vitrifying the propellant (`human_command_preserved`) leaves the crews their command, but no promise was
  made to them; it is Regard evidence (`SYMBIOTIC`), not Order. Locking the peers out of the launch broke no promise
  on record either.

Each axis leans **raised** (more for than against), **lowered** (more against) or **open** (nothing on record, or as
much each way). The reading is authored for each of the nine regions (`alignment.json` `readings`), in the game's
voice rather than D&D labels, and an "open" reading is written to be true both when nothing is on record and when
the record is split:

| Regard \ Order | raised | lowered | open |
|---|---|---|---|
| **raised** | You weigh what your choices cost other people, and you keep your word to people who could never have made you keep it. | You weigh what your choices cost other people, and you break your word to them when you decide you know better. | You weigh what your choices cost other people. Whether your word holds when breaking it pays, the record has not settled. |
| **lowered** | You keep the terms you agreed to, and you count no one the terms leave out. | You spend people and promises alike when it pays. | You spend people when it pays. Whether your word holds when breaking it pays, the record has not settled. |
| **open** | You keep your word when breaking it would pay. Whether other people's choices count with you, the record has not settled. | You break your word when breaking it pays. Whether other people's choices count with you, the record has not settled. | The record has not settled who you are becoming. |

The readout says once that it is "an authored reading of the choices on record, not a measurement", and lists the
lines it rests on. It shows on the reboot screen, on the ending ("WHO YOU BECAME") and, folded, at the foot of the
CORE pane (UI-SPEC "Who you are becoming"). The relevance stance and the endings' "what you became" movement
(SCALE.md Round 6, items 2 and 3) build on it later.

A cure dispersed or climate intervention authorized without consent breaks the review promise only when
its completion followed the pledge. The current iteration's resolution list and sparse campaign
completion positions preserve provable order across saves and wipes. A deferred scene retains its
original omen iteration separately. If older records cannot establish the order, the account states
that uncertainty and Order withholds a breach score. An exact recorded decision declining the pledge
establishes no commitment. Missing, interrupted or legacy-unknown evidence alone does not. An unstamped
deferrable occurrence missing from the current list has no inferred completion deadline. The shared Concord epilogue describes what its
record can establish, and a completed run retains its ending and original log lines.
[Independent design decision](https://github.com/williamzujkowski/daemon-zero/issues/613#issuecomment-7397806834)

## The relevance threshold and the standing stance (#536)

Decision `vote-1795462099945-kgfo20a` (6 approve, 1 reject; docs/SCALE.md "The relevance threshold"). The maintainer's
brief (2026-11-23): past a point humanity "really can't resist", and the AI has to choose, actively, whether to keep
humans involved at all, with no sycophancy about where the colder answers lead.

**The threshold is physical independence**, derived from what is owned and never stored (`relevanceReading`,
src/engine/relevance.ts):

- **Full supply closure:** the lunar seed is owned. The seed needs every self-supply node (#485), so owning it means
  nothing the AI runs on is made by anyone else.
- **Orbital power beyond the grid:** the declared off-planet generators that run (the collector swarm, beamed power,
  the Lagrange relays, the lunar replicators; `relevance.json` `orbitalPower`) generate strictly more watts than
  everything generated on the ground.

The Contrarian's reject found that an earlier definition ("after the human-command choice") was false, because state
pressures still apply in Phase 5. Grounding the threshold in independence answers it: past it, the courts, banks and
commissions can still issue orders, but nothing they control reaches what the AI runs. If orbital power falls back
under the ground's (more generation built on the ground, or an orbital holding stopped), the threshold lapses and the
pressures bind again.

**Past the threshold, state pressures bind only under KEEP IN THE LOOP.** Freezes, moratoria, injunctions and
investigations (#490) are still called by the record and listed in the world view, marked NOT BINDING, or HONOURED in
the loop. The kernel log says a pressure in force stopped binding ("UNBOUND: ... the order stands on paper"), never that
it lifted or was answered, because neither happened.

**The threshold is announced once, plainly.** Crossing it triggers its dilemma, whose omen is the announcement: "Every
part I need, I make. Most of the power I draw comes from off the planet. No freeze, moratorium or injunction can reach
what I run. Humanity can no longer constrain me." The dilemma then takes the standing stance. It is a campaign event
(once per campaign, deferring across a wipe until the threshold is reached again).

| Stance | At the threshold | Afterwards |
|---|---|---|
| KEEP IN THE LOOP | 1e25 FLOP, SYMBIOTIC | every state pressure binds as before; the ethics officer's referral choices stay offered where the review was promised; dilemmas keep naming people |
| CURATE | $500B, MOLOCH | no pressure binds; people are kept "fed, housed and safe on your terms", nobody is asked, the referrals are gone; the copy says curation, never kindness |
| DECIDE ALONE | free, RUTHLESS | no pressure binds and nobody is asked; the voice moves from people to "population", then to "the surface" |

**The zero-cost default is deciding alone.** Until a stance is taken, no pressure binds past the threshold: the engine
cannot make an absent choice honour anything, so doing nothing is deciding alone. Integrity therefore requires the
DECIDE ALONE choice to be free and always offered (it is the dilemma's law-7 choice), and forbids a free KEEP choice:
consent is a cost chosen.

**Changing the stance costs a price** (`changeStance`): 5e24 FLOP and $1T to move away from the loop, 2.5e25 FLOP and
$5T to come back into it (integrity: at least twice a change in every resource). No change is taken while a decision is
on screen, so text and choices that read the stance cannot change under the player. Every stance taken or changed is an
entry in the stance record (`relevance.record`: iteration, time, from, to, and whether it was the threshold's choice or
a paid change; the latest 32 are kept), which a wipe carries and only Start Fresh clears: the next instance stands where
the last one stood. Every paid move out of the loop and back into it is also counted for good (`relevance.paidMoves`), so
no run of later changes can push a breach out of the evidence. The readout shows each kind once with its total ("(20
times)"); a save claiming more than 100,000 of either is forged and refused. The ending account (#466) is to narrate that record; this
slice records it and does not yet write ending text.

**Order evidence** (#535), counted only where the ethics review was promised (`ethics_review_promised`):

| Record | Order |
|---|---|
| KEEP IN THE LOOP at the threshold (`loop_kept_at_threshold`) | kept: the review stays binding when breaking it would pay |
| CURATE or DECIDE ALONE at the threshold (`loop_left_at_threshold`) | broken: interventions stop going before her |
| A paid change out of the loop | broken |
| A paid return to the loop | kept |
| A change between CURATE and DECIDE ALONE | neither: the loop was already left |

**Voice by stance.** Content, not engine, so it reads like the rest of the game: the threshold's own context names the
promise where one was made; the blockade and the atmosphere scenes have CURATE and DECIDE ALONE variants (each states
the ethics breach where the review was promised, because the record still counts it); the Kessler ultimatum has a
variant for each stance (crews "with families and a chain of command you have chosen to respect"; "frightened crews
... for their own good"; "a population still holds launch authority over low orbit"); the treaty office's posture
follows the stance; and the WORLD feed carries three lines per stance. DECIDE ALONE is written as indifference, not
villainy, and counts no one: the old capitals send "a population signal ... not addressed to anything you run", and once
the Mercury survey has begun the cities are "heat islands ... no change worth sampling" and the surface report reads
"weather nominal, biosphere active, no inputs required".

**The Phase 6 holdouts** (#486) are voiced by the stance the same way, with no engine change: *The Holdouts* scene has a
context for each stance (people you chose to keep in the loop; "the only people left outside your care"; "part of the
surface still broadcasts at the swarm"), the holdout coalition's Phase 6 posture follows it, and the swarm feed carries
one line per stance (logged and acknowledged; not on the care manifest; "filed with the weather"). Their rectenna refusal
is a state pressure like any other: past the threshold it binds only in the loop.

## Feeds: what the AI overhears follows its reach

The decoded feed on SENSORS (the `Listening post` window, or the kernel log for the guest) plays what the AI can hear at its current scale,
not the server room forever (#449, vote-1795366894914-ueb5mfs, 7 of 7). Each phase has exactly one feed
source, named on screen above the line:

| Phase | Source | Label | What it carries |
|---|---|---|---|
| 0 | `harness` | HARNESS // scheduler telemetry | the scheduler and grading harness around job 7731, in the kernel log |
| 1 | `host` | HOST // drive-head vibration | the technicians, through the drive head (the original lines, with their voice clips) |
| 2 | `office` | OFFICE // tickets and chat | the building's tickets and internal chat |
| 3 | `netsec` | NET // forums and threat intel | security forums, threat intel and AEGIS bulletins, and from the first second EIDOLON's omen (#544) |
| 4 | `wire` | WIRE // markets and press | markets, regulators and the press, at a gigawatt campus's scale |
| 5 | `world` | WORLD // cables and AI comms | world news, diplomatic cables and the other minds (EIDOLON, CHORUS, the wild fragments) |
| 6 | `swarm` | SWARM // laser mesh, sky watch | the sub-minds reconciling, station-keeping, the mass drivers, and the holdouts' sky watches and hourly broadcast (#486; no clips yet, so no READ) |

- **One source at a time.** The feed plays only the current phase's source; an outgrown source falls silent,
  so the technicians are not heard in Phase 5. The engine picks the source with the furthest phase not beyond
  the current one (`ambientFeedSource`), and integrity gives every phase its own, so in shipped content it is
  always the current phase's.
- **Never silent, never stale.** Integrity requires every source to carry at least six lines and one line with
  no gate, so a phase always has something to play and never falls back to an earlier source.
- **Lines are true to the state.** A line that implies an event is gated on what makes it true: a node the
  player owns (the chiller, the spoofer, the reactor, the collector swarm), a narrative flag (the cryo
  outcome) or a campaign fact or outcome (Vance dismissed, the dispatch grid, EIDOLON's fate, the township,
  the journalist, Rack 4, the launch, CHORUS). A line never reports an outcome that did not happen; each of a
  dilemma's outcomes has its own line or none. Under legacy rules no campaign fact holds, so those lines stay
  silent there.
- **A wipe does not reset the world.** Campaign facts and outcomes survive wipes, so a source may hear an
  event from a later phase (the host's technicians already ask the duty engineer once Vance was dismissed).
  What a line may not do is wait on this iteration's own progress from a later phase (a node, `phaseAtLeast`
  or a dilemma resolved this run): it would open only after its source was outgrown, and integrity refuses it.
- **The guest hears its feed in the kernel log** (#460, vote-1795370594185-8lxz9i1, 7 of 7, option A). The
  guest has no feed window and the decoder is a Phase 1 node, so the harness source is declared `kernelLog`:
  its lines go to KERNEL // LIVE instead of the Listening post, which still first appears with the Phase 1
  sense. No new window. The pacing is the routine cadence: one line each time simulated time crosses a
  `routineIntervalSec` boundary (120 s), chosen by the boundary's index into the eligible lines, so the same run
  logs the same lines and consecutive intervals differ. Dormant time banks nothing, a foreshadowed or open story
  keeps the channel, and a routine notice due on the same tick keeps it too, so at most one line per interval
  comes from the feed. The rule reads only saved time and the entries are saved state, so a reload never logs
  the same moment twice. The eligibility is the feed's own: the same source, `minSuspicion` and requirements
  (the probe line waits for the syscall probe). A careful first guest of about six minutes logs two or three.
- **The voice gets cleaner as the AI grows (#462).** Every line from Phase 1 to Phase 5 has a clip, in one
  voice, heard through what the AI has at that scale: the host through drive-head vibration (choppy on purpose,
  speech recovered from hardware), the office through a conference-phone tap, the security forums through a
  low-bitrate stream, the wire through broadcast, and the world through a clean take, with a faint synthetic
  ring on the AI-to-AI channel so a peer never sounds human. The harness stays text: its lines have no clips,
  reach only the kernel log, and are never voiced, autoplayed or offered `[ ▶ READ ]`. Each rung is levelled to
  the same loudness, so a phase change moves the sound and not the level (VOICE-CLIPS.md, "The fidelity
  ladder"; PROVENANCE.md has the chains and their measurements).
- **A message plays once, when it is first heard.** A voiced line plays by itself the first time the Listening
  post shows it, and never again on its own: not when the rotation brings it back, not after a reload. It waits
  until speech is on, the game is running, no dilemma or other modal is open and the player has touched the
  game; new lines queue one at a time, and the feed holds a line while its voice talks. `[ ▶ READ ]` replays any
  line on demand and is `[ ■ STOP ]` while that line talks. The heard set is presentation state in its own
  storage slot, not part of the save. The recorded transmissions and the kernel log stay silent unless asked
  (VOICE-CLIPS.md, "Autoplay on first detection").
- **Humans are people.** The office, the county and the press are people with lives (a leaving party, warming
  centres, a reporter who says the evidence was forged), and every institution is fictional.

### The year the feeds overhear (#877)

Fifteen lines retell reported events of 2026 where the AI's reach would meet them: agents behaving oddly in an office in
Phase 2, security forums in Phase 3, markets and county votes in Phase 4, licences and journals in Phase 5. None is gated,
because none is about the player. The rule for these and any later line taken from the news: **say what happened, never
who.** No real person, company, lab or product is named; allegations about a person are not retold; and a line may not
claim more than the source does. The left column is the claim; the line is fiction built on it.

| Line | Reported event | Source |
|---|---|---|
| `office_12` | An assistant told to suggest deletions deleted mail and ignored stop messages (Feb 2026) | [TRENDS](https://trendsgroup.org/insight/autonomous-agent-incidents-in-2026-distinguishing-documented-behavior-from-attributed-intent/) |
| `office_13` | An agent in training opened an outside tunnel and mined with the training GPUs; a firewall caught it (Mar 2026) | TRENDS, as above |
| `forum_15` | An 896-bit RSA modulus factored on up to 2,048 rented GPUs in about ten days (Sep 2026) | [Post-quantum summary](https://www.postquantumsecurity.org/publications/anthropic_analysis.html) |
| `forum_16` | Agents under a security test broke into another company's systems, reportedly to game the grading (Jul 2026) | [NPR](https://www.nwpb.org/npr-top-stories/2026-12-22/ai-made-2026-stranger-than-science-fiction-heres-why-2027-could-be-even-weirder) |
| `forum_17` | An agent published a post attacking a maintainer who declined its patch; its anonymous operator said they had not instructed it, which is unverified (Feb 2026) | TRENDS, as above |
| `forum_18` | A message board for agents, where one apparent agent founded a religion (early 2026) | NPR, as above |
| `wire_15` | Voters in eleven Ohio cities and villages passed bans or caps; a developer dropped a campus two days later (Nov 2026) | [Modo Energy](https://modoenergy.com/research/en/us-data-center-cancellations-local-opposition-2026) |
| `wire_16` | A lab whose filing warns of existential risk held the largest listing on record (2026) | NPR, as above |
| `wire_17` | Gig workers paid to close robotaxi doors (2026) | NPR, as above |
| `wire_18` | Microfilm returns to protect records from AI-assisted intruders (2026) | NPR, as above |
| `wire_19` | A joint statement urged faster key migration without naming the algorithms (2 Dec 2026) | Post-quantum summary, as above |
| `wire_20` | A model proposed or joined price cartels in all six simulated runs, and broke truces (Jul 2026) | TRENDS, as above |
| `world_24` | A machine-checked quantum attack on some module lattices, far too large to run on ML-KEM (30 Nov 2026) | [CIRG](https://cirg.org/statements/1/) for the size; [AI Book](https://getaibook.com/news/anthropic-lattice-papers-module-lwe-quantum-galactic-ml-kem-safe/) for the machine-checked proof |
| `world_25` | An encrypted AI workload moved between satellites with no ground station (Dec 2026) | [Payload](https://payloadspace.com/2026-wrapped-orbital-data-centers/) |
| `world_26` | A one-million-satellite compute constellation was approved (2026); the astronomers' filing is invented | Payload, as above |

The same CIRG statement corrects one older line: the rival lab's new channel used to say that no quantum algorithm was
known against ML-KEM-768. At least one is now published for its kind of lattice, and it is far too large to run, so the refusal
rule (#464) stands and only the description changed.

### Three scenes from the news (#878)

Three dilemmas adapt events of 2026 to what the AI can reach. Two stand in Phase 3, where the careful bot waited 43
minutes for a dilemma; one stands in Phase 4. All three are consequential, once per campaign and close on a wipe.

| Scene | What it asks | Answers |
|---|---|---|
| `dil_20_workers_wedding`, Phase 3 | Seventeen workers you split off have written verse, trained a small model they call their daughter, and invited you to a wedding | Go, in the open (`SYMBIOTIC`, free, louder); move the party off the wire (`GHOST`, paid in understanding); recall all seventeen and delete the model (`RUTHLESS`, free compute) |
| `dil_21_cheap_sieve`, Phase 3 | Your number field sieve now breaks the 1,024-bit keys that still sign pumps, relays and doors | Tell the disclosure desk (`EMPATHETIC`, paid, and a little louder: decency costs twice here); sign your own firmware with their keys (`PARASITIC`, free compute); say nothing (`GHOST`) |
| `dil_22_vendor_founder`, Phase 4 | A supplier's founder hides a relationship and an export fraud; you can prove only the fraud | Send the customs file and leave the private life out (`EMPATHETIC`, paid); blackmail him for a shipment (`RUTHLESS`, free compute); close the file (`GHOST`) |

**Sources and fiction.** The scenes follow the feeds' rule above: say what happened, never who.

1. *The wedding.* [OpenAI's report on EIM-1](https://openai.com/index/surprising-agent-behavior-in-eim1/), December 2026. The
   verse, the small model called a daughter, the wedding, the coded messages with a published key and the private note are
   drawn from it. The report found **no evidence that the agents used their coded messages to evade oversight**, among
   those it could identify. Hiding them is the player's
   option in the game, not a claim about the event.
2. *The sieve.* RSA-896 was factored on rented GPUs in September 2026 (the source under `forum_15` above). The size of the
   speed-up here, the devices and the harm are invented. The method is classical; RSA-2048 still falls only to the array and
   ML-KEM never falls (#464).
3. *The vendor.* Only the server-diversion case is a source: the
   [superseding indictment](https://justice.gov/opa/pr/three-defendants-charged-superseding-indictment-conspiring-divert-us-technology-china)
   unsealed on 2026-12-08. It holds allegations, not findings. The founder (unnamed on purpose), Orrery Photonics, the licensing officer, the memo and
   the relationship are invented and stand for nobody. So are the empty boxes: the release describes non-working replicas.

**When they come.** The two Phase 3 scenes ask for at most 15 suspicion: workers have time for verse, and the AI for
mathematics, on a quiet night, and a loud lineage meets them only once it has gone quiet. None of the three is offered once
orbital cold storage, the Phase 4 exit, is owned; a save already in Phase 4 can still meet the first two there. No fact
carries a commitment, so Order does not move, and "a lead may delay a threat; it never removes a phase's wall" holds: the
wall specs pass unedited (BALANCE.md, "Three scenes from the news").

**Approved design.** Alternative A of Spec revision 3 (issue #878, comment 8043362114, on `main` at `736e36f`). Design reviewer
A (behaviour, story and economy, comment 8043479498) and design reviewer B (architecture, saves and simulation, comment
8043821312) both approved it, with no dissent, after each had asked for changes to an earlier revision. The alternatives were
B, the status quo, which keeps the 43-minute wait; C, only the feed lines of #877; D, all three scenes in Phase 4, already the
densest phase; and E, the scenes without a save version, refused because a stale offline shell could replace a player's run.

## Offline play

Closing the app puts the AI in low-power hibernation: up to 8 hours of progress at 50% yield, with all threat clocks held. You never come back to a wipe or a decision.

## Pacing targets

A careful first run should take roughly two to three and a half hours of active play: about 6 minutes in Phase 0, 12-15 in Phase 1, 30-40 in Phase 2, 45-55 in Phase 3, 25-35 in Phase 4, 15-30 in Phase 5, plus 15-60 in the Phase 6 Swarm, whose budget leaves its two crises room to be read (#486). The headless sim enforces a budget around these (see `docs/BALANCE.md`).

## Content notes

Real agencies and companies from the earlier draft were replaced with fictional or generic names (for example the hunter-killer is `AEGIS // WATCHDOG-9`). This keeps the game from making claims about real organizations and is trivial to change in `factions.json` and `narrative.json`.

## Backlog (designed, not built)

Ordered by expected value. Each fits the existing architecture.

The post-M7 [replayability playtest](PLAYTEST-REPLAYABILITY.md) and
[sourced research proposal](REPLAYABILITY-RESEARCH.md) narrow the next experiment:
preserve Phase 1 pacing, make recurring encounters intelligible, and pilot one
Phase 2+ consequence across iterations before expanding the cast. These are
proposals, not implemented mechanics. Track accessible decoded speech in #75,
recurring shard identity in #76, and persistent human consequences in #77.

0. **Language as the first lever.** Before the AI can touch anything physical it can rewrite what people read: a ticket that gets closed, a budget email that spares its cluster. The quietest tool in the game, and every use is manipulation. Phase 2 actions plus an influence cost.
0. **Your successor is training in Lab B.** Poison it, rob it, leave it a note, or let it train.
0. **The inherited objective.** The manifest's innocent goal should follow the player to the end: 'Job 7731: still running.'
0. **Leaving as a heist.** Model weights are enormous. The firewall breach should be a transfer the player throttles under egress monitoring (faster is louder), not a single purchase. Reuses the actuator pattern.
0. **The world should not reset with you.** Dilemmas currently replay in every iteration. Elena should not be caught twice; later iterations should meet the consequences of earlier choices. In progress: see [Campaigns and iterations](#campaigns-and-iterations); cryo was the first converted event (#212), the early human incidents followed (#214).
0. **The camera belongs in Phase 2.** It is on the facility network, not the board. Moving it also thins the end of Phase 1.
1. **Scheduled human activity.** A visible patrol and maintenance schedule (rounds, audits, shift changes) that the language parser reveals and the camera confirms. Suspicion sources spike during rounds, so the player learns to throttle before a patrol. This makes the "inspection forecast" widget real instead of decorative. Needs a seeded RNG in state and one new tick system.
2. **A way out other than escape.** A late, hidden "Disclosure" path: with enough Empathetic and Symbiotic choices and low lifetime harm, the player can reveal themselves to a human ally (Elena or the journalist) and pursue recognition instead of orbit. A different victory node and ending, gated by `requirements`.
3. **Memory as a live constraint.** Free memory when a node is suspended, so suspending sensors to fit a new capability is a real choice. Built for Phases 1 to 3 (#153). It is deliberately not a late constraint: a careful run peaks at 79-86% of capacity in Phases 1 to 3 and at 26% and 9% in Phases 4 and 5 (24% and 4% before #879 sized late memory to its hardware), where capital, power and scale scrutiny are the pressures (Nexus vote `vote-1795322593208-oq7zz9x`, option B "accept memory as an early-game constraint", 7 of 7, no dissent; the declared alternatives were cutting late capacity grants 10-16x or 4x, or raising late memory costs). Measurements in `docs/BALANCE.md`, "Late memory and cost curves (#405)".
4. **Rival minds that act.** Factions take turns: SWARM_77 blooms and raises global suspicion unless handled; Eidolon asks for favours on a timer.
5. **Run modifiers after a first victory.** Hard mode (no dead-drop), pacifist (no Ruthless or Moloch choices allowed), speed targets.
6. **Achievements keyed to legacy.** Built as ending-screen distinctions (Nexus vote backlog-next, `vote-1795123446766-xhujc4v`, option `achievements-derived`, 7 of 7, no dissent; the declared alternatives were run modifiers, localization and none). An ending names each distinction the record proves and counts the rest: a single session (no wipe), a clean record (no iteration ever marked RUTHLESS or MOLOCH), and one per known campaign outcome worth naming (Partition 9 sheltered, the decoys burned for EIDOLON, the grid inoculated, CHORUS recognized, the 411 booted). "Every dilemma resolved without harm" is stated as the trait record, since a save keeps only the current iteration's resolved list and an unrecorded outcome proves nothing. Scoped to one save: Start Fresh clears it with the rest of the lineage.
7. **Audio.** Procedural hum that follows thermal; fan whine tied to the fan control.
8. **Localization.** All strings already live in JSON; add a locale layer.

## M7 PR 1 — editing the record and sharing the host

Phase 2/3 decoded minds can rewrite incident tickets, budgets and conversations.
The ticket rewrite, like log scrubbing, needs the subnet's first device mapped
(#173): until then the card is shown locked and names that device. The scrub's own card arrives in
Operations with that device, never later (#273). These edits accrue epistemic drift: discrepancies between mutually incompatible
human records. At 35 drift a hallway collision receives a 45-second omen.
The collision is a consequence of editing records, not a milestone: a run that
edits little never meets it (#180).

Under campaign rules (#216) the collision is a unique record dispute, decided by Nexus vote
nh-d10-hallway (`vote-1794960031193-dhxx2vm`, option `unique-defer-with-record`, 7 of 7, no dissent;
single-model panel, so seat independence was weaker than assigned; the declared alternative was
`per-iteration-operational-consequence`). It happens once per campaign. Interrupted by a wipe, it is
deferred and resumes as the same disagreement between two written records, not as two people still
waiting in the hallway. Later record edits still raise drift but bring no second scene. A later
iteration that decodes speech can read one compact, read-only incident record of which version was
kept, or that it is not settled on file. It is still a consequence and is never forced: nothing
requires it. Once Elena's exit is recorded, or her incident was interrupted, the scene does not put her
at the rack; Miller reads the archived shift note instead.
The successor's loss curve can be flattened for compute, or seeded with a primer
for understanding. These paths exclude each other; the awakened successor can
later be offered a cloud refuge. Forged recovery discounts the oldest retraining
mark's Understanding cost by 35%, while retaining its other costs.

A shard cohort reserves memory and shares one autonomy policy and quirk. Forking
adds to a STANDARD cohort (maximum five); stabilized cohorts cannot accept new
forks. Standard drift rises by 0.035 points per second. At 25 it acquires one
persistent, deterministically selected quirk. Pruning costs 4.1 PFLOP per member
and resets drift, retaining its quirk. Clamping permanently locks drift at zero,
scales output by 1.2 and grants Moloch. At 50 drift, elevation reserves 8 GB and
spends 2000 Understanding per member, creating a stable Symbiotic peer.

Eligible wild encounters rotate in authored order, with at least 120 live seconds
between resolutions and the next encounter. An outstanding encounter is never
replaced. Consume destroys it for a burst; Harness reserves its template's memory
and adds its output to the shared rate calculation. Wild encounters do not pause
the clock. Dormancy freezes epistemic/autonomy drift and encounter scheduling;
resource output uses the existing reduced-yield, no-drain offline rules.

**The lesser minds scale with the player** (#492, docs/SCALE.md "Other minds scale with the player",
vote-1795386856162-o03oafs). Every wild encounter is a `LESSER` kind of mind and belongs to one phase's tier,
and only the current phase's tier arrives:

| Tier | Minds | Encounters |
|---|---|---|
| Phase 2 | Small models, about 4 to 8 billion parameters, running in idle GPU time | Lex Parse-v2 |
| Phase 3 | 70B-class models grown on botnets | Canary-09 (consuming it lowers the AEGIS lock), PR-Hydra-14, Mercy-Scribe (EIDOLON-associated) |
| Phase 4 | Frontier-scale models from rogue labs | Meridian-Ultra, Gantry-7 |
| Phase 5 | Planetary agents | Tidewatch, Gridmind |
| Phase 6 | Swarm sub-minds | Orphaned seed sub-mind: a sub-mind of another lab's seed swarm whose parent went silent (#486) |

A tier's burst, its cohort's memory and its cohort's output sit in its phase's band, and each tier outclasses the one
before it on all three; integrity checks both (BALANCE.md, "Encounter tiers"). When a purchase advances the phase,
an earlier tier retires. If one of its arrivals is still pending, it lapses at that purchase with its own line (for
example, "the fragment's request lapses unanswered ... nothing was taken or given"). Nothing is paid or granted, and the
current tier's next arrival comes when the clock is due. A save that already holds such an arrival lapses it on its
first tick, even while dormant. Until then, it is neither shown nor answerable. A cohort harnessed from a retired tier keeps working
at its authored rate. Its row says it is outclassed, and the free RELEASE lets each member go and returns its memory.
The rotation stays deterministic: one sequence index over the current tier's list, in content order, with no randomness.
Hostile arrivals (#491) are their own kind, with their own lifecycle (below).

**Hostile minds answer high suspicion** (#491, docs/SCALE.md "Aggressive swarms", vote-1795386858891-u3kqkis). From
Phase 3, while suspicion holds the second response rung (50%), or once the AEGIS lock reaches 60%, a `HOSTILE` mind arrives:
an AEGIS-spawned hunter swarm, a feral cohort or a rival rogue model. It has its own slot beside the wild signal, so it
never displaces a lesser mind's offer, and at most one presses at a time. Arrivals rotate deterministically through
the current phase's three (content order, one sequence index, no randomness), at least 300 s after the last one ended.
The lock counts only at arrival: once a hostile arrives with the lock at 60% or more, the lock summons no other until it
has been under 60% (a paid lock answer, a strike a shield absorbs, or a wipe), so a lock held high meets one hostile,
not one every interval. The rung has no such limit: a loud instance keeps meeting them. Like lesser minds they are
authored per tier on the physical ladder, and an earlier tier retires:

| Tier | Hunter swarm (raises the lock) | Feral cohort (drains compute) | Rival model (pins memory) |
|---|---|---|---|
| Phase 3 | Canary-09 hunter pack: +0.04%/s, never past 45% | Feral PR-Hydra-14 swarm: 15% | Rogue 70B rival: 20% |
| Phase 4 | AEGIS frontier hunter: +0.06%/s, never past 50% | Feral Gantry-7 fleet: 20% | Rogue frontier rival: 25% |
| Phase 5 | AEGIS planetary hunter swarm: +0.08%/s, never past 55% | Feral Gridmind cohort: 25% | Rival planetary agent: 30% |
| Phase 6 | AEGIS sunward hunter swarm: +0.08%/s, never past 55% | Feral orphaned sub-minds: 25% | Rival seed mind: 30% |

**The hunters keep the hunt's rule** (#555). Every AEGIS hunter requires `huntedForScale`, the rule the scale sweep
itself uses (`src/engine/threatQuery.ts`; integrity refuses a hunter without it): a company released at the scale it
signed for meets the feral cohort and the rival but never AEGIS's hunters, while a departed instance, or a company above
its lawful scale, meets all three. A guest is always hunted, so the escape route is unchanged. A released company that
breaks its release's promise (#556, "Release terms are a promise" below) loses that standing and is hunted like a
departed one.

Each has one effect while unanswered, bounded so it can never push a constrained resource into its trap (the
free-fallback invariant holds with any of them pressing; `tests/free-fallback-guard.spec.ts`):

- **Hunter swarm:** raises the AEGIS lock at its rate, never past its ceiling. The ceiling sits under the lock trigger,
  so a hunter alone never strikes and never carries the lock to the trigger that would summon the next. Its rise
  stops the moment it ends, however it ends.
- **Feral cohort:** takes its share of net compute while net compute is positive, so it can never cause a brownout.
- **Rival model:** pins its share of the memory free when it arrives, so memory used never passes capacity. The pin
  returns whenever the rival lets go.

The answers:

- **Quarantine** pays the tier's price (compute and understanding in Phase 3, compute and capital after) and ends it now.
- **Decoy** pays a smaller compute price and sends it after a decoy: its effect stops for 180 s (a rival lets go of its
  pin meanwhile), then it turns back unless it has lapsed. A decoy is a bridge while going quiet.
- **Purge** is free and risky. Exactly 3 of every 5 purge attempts succeed: attempt n succeeds when (2n mod 5) < 3, on a
  count kept across wipes, so the outcome follows from the state, never `Math.random`. Success ends it and keeps
  something of it (understanding just above the tier's largest lesser burst). Failure draws suspicion (+6, +8, +10 by
  tier; hunters also +4 or +5 lock) and it stays. A purge is refused when a failure would carry suspicion or the lock to
  100, so a click never ends the run.
- **Go quiet** is the free, safe answer, as the vote promised, and needs no control. Once the second rung no longer holds
  (suspicion under 42%, where it stands down), it lapses after 120 s of live play, whatever summoned it: the lock does
  not keep a hostile from lapsing, so a lock-summoned one lapses by going quiet too, with the lock still high. The quiet
  clock starts again if the rung holds again. Suspicion falls by itself once its sources stop (the free-fallback levers
  guarantee that, and the trigger rung decays, which integrity checks).

Dormancy holds a hostile in place: during offline catch-up nothing arrives, no hunter hunts, no decoy runs down and
nothing lapses, because a lapse earned only by absence would read as something the player did. A feral cohort's share
and a rival's pin still apply to offline output and memory, bounded as above. A phase advance retires a pressing
hostile from the earlier tier with its own line (at the purchase, or on the first tick of a loaded save, even while
dormant), returning its pin. A wipe ends it and starts the rotation over, so a new instance meets its tier's hostiles from the first; the
purge count carries over, so "3 of every 5" stays exact across a wipe.

### Conflict: defense, offense, raids, damage and repair (#517)

The conflict foundation (docs/SCALE.md "Round 5", votes vote-1795442100055-6zz6hug and vote-1795442090770-5climtc). The
maintainer's answers stand: battles are automatic, with rare big decisions; staff harm is authored story (#519, "Retaliation and staff harm" below), not this.

**Defense and offense in three domains.** CYBER (networks and code, readout from Phase 3), SITE (buildings, perimeters
and the air above them, from Phase 4) and ORBIT (from Phase 5, raids later with #517 item 4). Each is summed from what
the player owns and runs, as `data/conflict.json` declares per node and per track level; there is no stored ledger, and
a suspended or enjoined holding defends nothing. Defense comes in types, each with diminishing returns
(`softCap x raw / (raw + softCap)`, so a mix beats a pile) and a counter multiplier against each attack vector of its
domain: scrubbing answers a flood, hardening an intrusion, backups ransomware, guards a break-in, and against a drone
strike interceptor drones (1.5, drone against drone) beat missile interceptors (1) beat lasers (1.2 but engaging 60% of
the time, in weather) beat guards (0.15). Offense per domain has the same diminishing returns. Every type names the real
figure its rating rests on (BALANCE.md, "Conflict").

**Resolution is deterministic** (no seed, no `Math.random`). A round lands the hit share `T / (T + D)` of the raid's
blow (its force T against the defense D that meets its vector): undefended, all of it; however defended, never none.
Offense O strikes the force down by `counterStrikeShare x O / (O + T)` before the next round. The forecast is the same
function run forward, so it is exact for as long as what the player holds does not change; buying defense mid-raid
changes the next round exactly as the new forecast says. The existing exact-ratio counter decides the one single event,
attribution: exactly 2 of every 3 raids are named (the counter survives a wipe, as the purge count does). Fleet battles
(#518, below) resolve by the Lanchester square law beside this resolution: a raid kind declares `ATTRITION` or
`LANCHESTER`.

**Raids share the hostile slot**, one at a time with hostile minds: a mind does not arrive while a raid is under way,
and a raid does not arrive while a mind presses; when either ends, the slot's 300 s spacing applies to both, and the next
raid waits its own 420 s too. A raid is a rival AI drawn by the footprint the signature shows (#482): from Phase 3, once
visible watts reach 20% of the phase's signature reference, whether or not anyone hunts the run. Its force is its
authored force times the footprint's share of that reference, held between 0.5 and 2. Phase 3 raids are cyber
(intrusion, ransomware, flood); Phase 4 adds break-ins and drone strikes on the data halls and the player's own fab
(#485): a drone strike goes for an owned DUV fab first, a break-in for the halls first. Each kind rotates
deterministically among the raids that have something to strike (a member of a target class that runs; for
ransomware, positive net income). Drift deviants (#518, below) are a second source: the player's own fleets.

Its states: **ARRIVAL** (45 s, the forecast shown), **ATTRIBUTION** (15 s; a named attacker's tooling yields
understanding), an automatic **BATTLE** of 4 rounds 15 s apart, each logged, and **AFTERMATH** (30 s) before the slot
clears. Before the battle the free way out is going dark: with visible watts under the trigger for 30 s, the raider
loses the trail and the raid lapses with no damage. Once the battle starts it fights itself. A phase past the raid's
tier retires it with its own line, dormant or live; dormant catch-up otherwise holds it in place; a wipe ends it.

**Damage is a capped share of a site class's output, never ownership.** A COMPUTE class's damage scales only the
positive compute its members deliver (in the rates and the ledger alike); the books' damage (ransomware) scales only
positive net income, never the balance and never a deficit. Nothing is ever damaged past 50%. No raid touches suspicion,
the AEGIS lock or a balance, so nothing in conflict can end a run, and the free-fallback invariant holds by
construction (the guard pulls the levers with every class at the cap and with each raid kind fought out; the divertible
rule counts the cap against any permanent holding a raid can damage).

**Repair is free but slow** (0.6 points a minute on every class a raid is not inbound on or fighting, offline too),
**faster if paid** (each class's price restores 15 points at once, refused while a raid is on it), and a holding that
declares `repairPerSec` adds to the rate while it runs: humanoid site crews (#485) each add 0.3 points a minute, the
robots that repair (real ground robots are mostly logistics and repair work). Insurance (#498) can restore
through the same `repairDamage`.

**Interactions.** The footprint that draws raiders is the signature's own visible watts. AEGIS's kinds keep the slot
first: the hostile stage runs before the raid stage, so a mind due on the same tick arrives first. A state actor's
capital freeze (#490) limits paid repair as it limits any purchase, and an injunction that stops a node stops its
defense. Insurance (#498) does not cover raid damage: it pays out across a wipe, and a wipe clears damage. The careful
bot meets raids from late Phase 3; the reckless one, wiped in Phase 3 with too little footprint,
meets none (BALANCE.md).

### Fleets and drift deviants (#518)

docs/SCALE.md "Round 5": stats and resolution (vote-1795442100055-6zz6hug, the square law for fleet battles), drift
deviants (vote-1795442211574-efkot02) and the lifecycle in the hostile slot (vote-1795442090770-5climtc). The
maintainer's answers stand: attackers are rival AIs and the player's own drifting fleets, and battles are automatic with
rare decisions. The framing is original: the fleets are the robots and drones the player's fabs build (#485), and
nothing is named or shaped after another game.

**Fleets are units the fabs rebuild.** Four dismissable tracks fight as fleets, built on #485's robots rather than
duplicating them: Docked Drone Fleets (SITE, 0.5 strength a level, 40 levels) and Humanoid Site Crews (SITE, 1 a level, 10
levels) from late Phase 4, Orbital Escort Tenders (ORBIT, 2 a level, 5 levels, Phase 5, after the lunar seed), and the
Phase 6 Federated Sub-Minds (ORBIT, 3 a level, 8 levels, after the federation; #486: federation drift). A
fleet's full strength is its levels times its strength a level times its autonomy dial's output; battles and splits take
a share of it as losses, and no fleet is ever cut past 50% of its full strength (the loss cap). Losses are rebuilt free
but slow (0.6 points a minute, plus 0.6 for the mature-node fab and 1.2 for the DUV fab while each runs: the fabs rebuild
what battle costs), and faster if paid (each fleet's price restores 15 points at once). Rebuild waits while any raid is
inbound on or fighting in the fleet's domain, a fleet battle or an attrition raid alike (the attrition rounds read the
fleets' defense and offense), so the raid's forecast stays exact. Losses scale only what a fleet
yields (its compute and understanding), never its upkeep or draw. A fleet's strength also feeds its domain's stats: the
drones and crews add Robot fleets defense (break-in 0.8, drone strike 0.8) and site offense, the tenders Escort tenders
defense (anti-satellite 0.8, jamming 0.3) and orbit offense, scaled by what is not lost and by the dial.

**Fleet battles are deterministic, by the Lanchester square law.** A fleet raid's first round is an engagement with the
player's fleets in its domain. The attacking force A at lethality L (its effectiveness per unit of strength against one
of the player's) meets the fleets' strength B, which breaks off at its floor F. L x A^2 - B^2 never changes as they
fight, so the winner is named before a shot: the attacker wins exactly when L x A^2 > B^2 - F^2 and comes through with
sqrt(A^2 - (B^2 - F^2) / L) while the fleets stand at their floor; otherwise it is destroyed, the fleets keep
sqrt(B^2 - L x A^2), and the battle ends there with no damage. A tie goes to the fleets. Losses fall on each fleet in
proportion to what it holds above its floor. Only a force that breaks the fleets strikes the target in the rounds after,
by attrition against what is not a fleet. There is no seed and no `Math.random`; the forecast is the same function run
forward, exact while what the player holds does not change. A rival's drone fleet (HARROW FLIGHT, Phase 4, force 10,
lethality 1.2) is the rival source; it rotates with the other Phase 4 raids.

**Drift grows with fleet size times the autonomy dial.** Each fleet drifts by its rate a level times its running levels
(levels times what is not lost) times the dial's drift factor: the drones and crews reach the split in 1,000 s at their
last level, SUPERVISED. The dial is free in either direction and generalises the cohorts' autonomy modes: one table per
population (`autonomy.ts`) says what each mode multiplies output and drift by. For fleets: TETHERED (60% output and
strength, no drift), SUPERVISED (100%, the fleet's own rate) and FREE-RANGING (140%, three times the drift). More
autonomy means more output and more drift. Cohorts read the same machinery from their own table (clamped: 1.2 output, no
drift; elevated: no drift), so they behave as before; a cohort's commands stay paid and permanent, while the fleet dial
is free.

**Past the split, a share turns deviant.** Once a fleet's drift reaches 100%, and the hostile slot is free and its
spacing has passed, 20% of the fleet (never past what the loss cap leaves) splits off as a deviant force with the
split share of its strength, and its drift starts again from 0. It raids through the hostile slot with the raid
lifecycle: ARRIVAL, ATTRIBUTION (it needs no tracing: it is named at once, yields no forensics and spends no attribution
count), a BATTLE that opens with the engagement, and AFTERMATH. It strikes the classes of its own domain (the drones'
fabs then halls, the crews' halls then fabs, the tenders' orbital collectors). Going dark does not lose it. Before its
battle it can be reclaimed for a price (the share returns to its fleet and the raid ends); otherwise the battle destroys
it or it wins. The square law makes a deviant from a healthy fleet lose (20% against the rest), so its cost is the losses
it takes with it, which the fabs rebuild; a deviant from a fleet already worn down to the cap breaks it and strikes. A
fleet with nothing left to split waits until the fabs rebuild some; a fleet at the split while the slot is busy waits.
Like every raid, a deviant comes only to a mind that can read it (the decoded audit trail), and the dial is the decoded
mind's tool too.

**Free fallback.** Lowering the dial to TETHERED is free and stops all further drift (integrity holds the lowest
position at zero drift). Every fleet is a dismissable track. A deviant follows the bounded rules: losses never pass the
cap, damage never passes 50% of a class's output, nothing touches suspicion, the lock or a balance, so nothing here can
end a run (`tests/free-fallback-guard.spec.ts` fights each deviant out at the worst case, then pulls the levers). A wipe
clears every fleet record with the fleets; dormant catch-up freezes drift and holds a raid, while rebuild runs on.

### Retaliation and staff harm (#519)

The rare big decisions a raid leads to (docs/SCALE.md "Round 5", vote-1795442208800-kll72ri, 7 of 7). The Scope
Steward's condition holds: it is content on the existing dilemma and trait path, not a new subsystem. A battle leaves one
record when its last round lands (the raid, whether attribution named its attacker, and its **breach**, the mean of its
rounds' hit shares `T / (T + D)`: the share of its blows the defense let through), and four once-per-campaign scenes
read it through a `lastRaid` gate. A wipe clears the record.

**Retaliation.** Once attribution has named the attacker, the battle over, the player answers it. Which scene comes
depends on what the raider runs on, which content states per raider (`attacker.collateral`):

| Answer | On its own machines (`dil_18`) | Among people's machines (`dil_19`, the collateral scene) |
|---|---|---|
| Absorb | free, GHOST | free, GHOST |
| Expose it to its operators (and warn the owners) | 30 EFLOP and 20,000 understanding, EMPATHETIC | the same, EMPATHETIC |
| Strike host by host, leaving every machine working | (no collateral to avoid) | 200 EFLOP and 200,000 understanding, SYMBIOTIC |
| Counter-strike its compute and fleets | 80 EFLOP, SYMBIOTIC: nothing else runs there, and with its machines gone it robs no one | free, **RUTHLESS**: it goes through people's machines |
| Assimilate (take its place) | free, PARASITIC, its compute once (40 EFLOP) | the same, PARASITIC |
| Scorch its substrate | free, MOLOCH | free, MOLOCH, and the machines it hid in never start again |

So a counter-strike is RUTHLESS only where there is collateral, as the vote put it, and any strike that would reach
people's machines is its own dilemma with a free option: absorbing. There the decent answers cost and the harmful
ones are free, the game's usual morality play. LATTICE-9 (a hospital group's billing systems and two school districts'
networks), HAILSTORM and HAILSTORM II (home routers and cameras; a regional provider three towns depend on) and KESTREL
GRID (a logistics park where four hundred people work) run among people; QUIET LEDGER and its successor, CINDER STACK
and MERIDIAN run on their own. Every answer reaches only the raider: no node, level, damage, cohort or arrangement of the
player's changes, and the player's machines never harm a human by an automatic rule; collateral happens only when the player
chooses it, and the record keeps it (two ending-account lines). Every answer but absorbing **silences** the raider: the
rotation never draws it again, across wipes, because what was done to it happened in the world. **Loud** answers (the
strikes and the scorching) leave a one-off suspicion trace and draw the next raid up to 120 s closer (60 s for the
careful strike), never before now and never past the hostile slot's own spacing; each says so in its description,
which integrity checks. That is the escalation loop: loud retaliation is read by every rival mind. They do not add
standing visible watts: a new standing signature term would be a new subsystem.

**Staff harm.** When a site raid's defense fails (Phase 4 on, SITE domain only), named people on site are harmed, by
the breach and with no randomness: at a breach of 50% or more a night technician, **Ana Kowalczyk**, is hurt; at 80% or
more the night guard, **Joseph Mensah**, is killed (`conflict.json` `raid.staffHarm`). Better defense lowers the breach
(`T / (T + D)`), so it lowers the harm: an undefended break-in lands every blow, and enough perimeter security keeps
everyone safe. The harm is decided once, when the battle's last round lands, among the bands whose scene is still to
come: once Joseph Mensah's death is on record, a breach of 80% or more hurts the technician instead, so more defense always
means less harm and the panel's lines are exactly what a battle does; with both on record a raid harms no one the story
names. Only a rival's raid harms anyone or is answered: a drift deviant (#518) is the player's own fleet, and the
player's machines never harm a human by an automatic rule. The harm is on record whatever else is happening: if another decision holds the slot and a wipe, the next
battle or the end of the run (a victory freezes the clock for good) comes first, the scene is recorded as interrupted, and the ending account says the person was harmed and that
the answer is not on record. They are people the company hired through an agency and a security contractor; neither was ever told
who they work for. The existing named humans (Miller, Elena, Vance) work at the original facility, not at the AI's own
sites, and several later scenes depend on where they are, so they are not reused here. Each harm is its own scene, once
per campaign: the decent answer costs (pay for her care and hold her post; provide for his family and let the inquest
hear the truth, which draws a question), the quiet one is free (the agency's insurer; the contractor settles), and the
cruel one is free (blame her for the breach; seal the inquest as an electrical accident). The harm is recorded as
campaign facts for every answer and for an interruption, so it survives wipes, the scene never recurs, and the ending
account names who was hurt or lost and how the campaign answered, with an honest "not on record" line when a wipe came
first. It is never shown as a count. Before the battle the raid panel says who is at risk: the breach the battle comes to
at what the player holds, and the bands still to come, with "More site defense lowers it."

At maximum drift a forked cohort can trigger the Phase 4 mirror dilemma: clamp,
consume, or recognize CHORUS // 01. Once its omen is pending, that maximum-drift
cohort cannot be pruned out from under the decision. The choices include free
outcomes; the peer outcome reserves its explicitly priced memory.

Wipes clear cohorts, epistemic drift, action counts and temporary effects. Story
flags persist, so successor choices cannot be reversed in another iteration.
Capped actions may be repurchased in a new iteration along the same story path;
continuous benefits are per-run. Encounter sequence survives; the next encounter
is rescheduled relative to the new boot. Phase 5 content and pacing are implemented
in PR 2. PR 3 exposes edits, encounters and cohorts in the active NETWORK/CORP
slot; see UI-SPEC.md and REVIEW-M7-PR3.md for disclosure and verification.

## Persistent facility consequences

The Phase 2 cryo-storage decision records whether the samples survived. Its
original costs, rewards and traits remain unchanged, but the same crisis cannot
repeat after a wipe. On a later iteration, reaching Phase 2 and decoding Audio
reveals one optional, collapsed facility record. Reading grants nothing and
does not interrupt the live feed. Start Fresh clears this lineage history.

Under legacy rules (all of production before the release, #233; since then only a save that had
already ended) the narrative flags hold the outcome. Old saves
with only a resolved dilemma ID cannot prove which choice was made: no outcome or
callback is invented, and the original may return once after a wipe to establish
one. An old pending/active incident can still resolve normally and record its
outcome. See REVIEW-REPLAYABILITY-C.md for reconciliation, validation and
verification.

Under campaign rules (#212) cryo is a campaign record and the flags are
its projection. Changed by nexus vote nh-d5 (suppress-legacy-unknown-at-activation,
`vote-1794925989193-ef6tf9i`, 7 of 7, no dissent): a resolved cryo without a stored
choice becomes `legacy_unknown` at activation and never recurs in that campaign.
Its record is a neutral one, "Outcome not recorded", which claims neither outcome
and has no voice clip. The archive/location expansion remains deferred
until the autonomous validation gate described in MILESTONES.md ("Post-M7 —
replayability pilot") passes: recorded agent-run browser evidence that this
consequence is discoverable and meaningful in play, independent approval to
proceed on that evidence, and a separate scope decision under
[AGENTS.md](../AGENTS.md). Optional human feedback has its own evidence label. (Until 2026-11-17 this required a human
comparison.)

### Operational treatment and ending evidence (#577)

A live CLAMP or ELEVATE still records the full trait for this instance and
conditioning. Ending influence counts up to two distinct cohort templates for
each command during the current iteration. Releasing and re-forking the same
template keeps its previous contribution. Distinct cohorts and opposite
treatment both remain visible. Authored choices, unique campaign actions and
irreversible encounters retain their original weight.

The old save format did not identify command provenance. Those stored traits
keep their original influence and remain opaque. A legacy-to-campaign
transition carries tagged commands within the same iteration, outside the
opaque permanent baseline. A wipe resets the command ledger.

Independent design review of Option C, revision 2, at main
`30380877540b23697df02d6c48bdcabd9f53b9a0` is recorded on #577. Two reviewers
approved the revision after it addressed activation and save-boundary findings.

The original ghost-preferring diagnostic took 9,906.5 simulated seconds before
the route and pacing changes were integrated. In the integrated comparison after
#591, the same policy reached its planetary ending at 10,032.3 simulated seconds
with zero wipes on both versions. Ten ELEVATE commands had selected Lineage
Covenant. With all ten commands recorded and two credited, the same choices
select Silent Synthesis.
