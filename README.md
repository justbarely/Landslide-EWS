# AI-Based Landslide Early Warning and Risk Monitoring System — Dima Hasao, Assam

Team **HEX CODERS** · 26CS101 Software Development Practices · I Year AI & DS, Section E
Sivabalan P. (26AD389) · Rohith M. (26AD330) · Samuel S. (26AD350) · Sridhar (26AD396)

An operations dashboard for district officers and an offline-capable citizen app. Each
1 km² cell gets a risk score that combines how weak the ground is (susceptibility) with
how close recent rain and soil moisture have pushed it to failing (trigger).

## Run it

No install, no build step. From this folder:

```
python -m http.server 8000
```

Open `http://localhost:8000` (dashboard) and `http://localhost:8000/phone.html` (citizen app)
in two tabs of the same browser. Authorise an alert on the dashboard and the phone shows the
broadcast banner; hold SOS on the phone and it appears in the dashboard activity feed.

## Project structure

```
index.html        operations dashboard
phone.html        citizen app
css/style.css     shared styles
js/model.js       risk formula, thresholds, sample grid
js/dashboard.js   map, cell inspector, authorisation gate, activity feed
js/phone.js       press-and-hold SOS, offline outbox, broadcast banner
js/bus.js         message channel between the two pages
docs/             flowchart and screenshots
```

## Core algorithm — pseudocode

```
BEGIN
  FOR each cell IN grid
      s        ← RandomForest.probability(cell.features)          // susceptibility, 0..1
      rain     ← MIN(rainfall_7day / 150, 1)
      soil     ← CLAMP((soil_moisture − 0.30) / 0.15, 0, 1)
      trigger  ← 0.6 × rain + 0.4 × soil
      risk     ← s × trigger                                       // multiply, never add

      IF      risk ≥ 0.32 THEN level ← SEVERE
      ELSE IF risk ≥ 0.20 THEN level ← HIGH
      ELSE IF risk ≥ 0.10 THEN level ← MODERATE
      ELSE                     level ← LOW

      IF level IN {HIGH, SEVERE} THEN
          CREATE alert WITH status ← PENDING, expires ← now + 90 min
  END FOR

  WHEN officer clicks AUTHORISE on alert
      IF officer_id is empty        THEN REFUSE "officer ID required"
      IF now > alert.expires        THEN REFUSE "alert expired"
      IF officer already approved   THEN REFUSE "same officer cannot approve twice"
      ADD officer to alert.approvals
      IF level = SEVERE AND approvals < 2 THEN status ← PENDING_SECOND
      ELSE
          status ← AUTHORISED
          BUILD CAP 1.2 message, WRITE audit entry, BROADCAST to citizen app

  WHEN citizen holds SOS for 2 seconds
      SAVE report to outbox
      IF online THEN SEND to control room ELSE KEEP queued until signal returns
END
```

## Why multiply, never add

A landslide needs weak ground **and** heavy rain together. Adding the two would raise
alarms on a dry cliff, and on flat ground during a cloudburst.

## Status and honest limitations

- **Sample data.** The trained model and feature tables from the first prototype were lost.
  This version uses a deterministic sample susceptibility surface so the interface runs; it is
  labelled on screen. The model is being rebuilt from the GSI inventory.
- The first prototype's model: Random Forest, 300 trees, 451 GSI records + 451 pseudo-absences,
  held-out accuracy 78.8 %, ROC AUC 0.867, Cohen's κ 0.576.
- Weather here is a **scripted storm**, not observed data.
- Cell broadcast, responders and shelters are **simulated**. No real gateway is contacted.
- The timing half is a calibrated threshold rule, not a trained model.

## References

Kirschbaum, D. & Stanley, T. (2018). *Satellite-based assessment of rainfall-triggered landslide
hazard for situational awareness.* Earth's Future, 6, 505–523. · Geological Survey of India,
Bhukosh National Landslide Inventory · OASIS Common Alerting Protocol v1.2.
