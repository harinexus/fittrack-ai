import type { NormalizedLandmark } from '@mediapipe/tasks-vision'
import { describe, expect, it } from 'vitest'
import {
  POSE_LANDMARKS,
  PushupPoseEngine,
  SquatPoseEngine,
  estimateMetCalories,
} from '../utils/poseEngine'
import {
  formatRepAnnouncement,
  getLocalizedCue,
  parseVoiceCommand,
} from '../utils/voiceCoach'

function makeLandmarks(visibility = 0.95): NormalizedLandmark[] {
  return Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility,
  }))
}

function makeSquatFrame(
  kneeAngleDeg: number,
  torsoLeanDeg = 10,
  visibility = 0.95,
): NormalizedLandmark[] {
  const pts = makeLandmarks(visibility)
  const knee = { x: 0.5, y: 0.6, z: 0, visibility }
  const ankle = { x: 0.5, y: 0.9, z: 0, visibility }
  const rad = (kneeAngleDeg * Math.PI) / 180
  const hip = {
    x: knee.x - 0.3 * Math.sin(rad),
    y: knee.y + 0.3 * Math.cos(rad),
    z: 0,
    visibility,
  }
  const leanRad = (torsoLeanDeg * Math.PI) / 180
  const shoulder = {
    x: hip.x - 0.3 * Math.sin(leanRad),
    y: hip.y - 0.3 * Math.cos(leanRad),
    z: 0,
    visibility,
  }

  pts[POSE_LANDMARKS.LEFT_SHOULDER] = shoulder
  pts[POSE_LANDMARKS.LEFT_HIP] = hip
  pts[POSE_LANDMARKS.LEFT_KNEE] = knee
  pts[POSE_LANDMARKS.LEFT_ANKLE] = ankle
  return pts
}

function makePushupFrame(
  elbowAngleDeg: number,
  bodyLineDeg = 175,
  visibility = 0.95,
): NormalizedLandmark[] {
  const pts = makeLandmarks(visibility)
  const elbow = { x: 0.35, y: 0.6, z: 0, visibility }
  const wrist = { x: 0.35, y: 0.85, z: 0, visibility }
  const rad = (elbowAngleDeg * Math.PI) / 180
  const shoulder = {
    x: elbow.x + 0.25 * Math.sin(rad),
    y: elbow.y + 0.25 * Math.cos(rad),
    z: 0,
    visibility,
  }
  const hip = { x: shoulder.x + 0.3, y: shoulder.y + 0.05, z: 0, visibility }
  const shAng = Math.atan2(shoulder.y - hip.y, shoulder.x - hip.x)
  const ankAng = shAng - (bodyLineDeg * Math.PI) / 180
  const ankle = {
    x: hip.x + 0.3 * Math.cos(ankAng),
    y: hip.y + 0.3 * Math.sin(ankAng),
    z: 0,
    visibility,
  }

  pts[POSE_LANDMARKS.LEFT_SHOULDER] = shoulder
  pts[POSE_LANDMARKS.LEFT_ELBOW] = elbow
  pts[POSE_LANDMARKS.LEFT_WRIST] = wrist
  pts[POSE_LANDMARKS.LEFT_HIP] = hip
  pts[POSE_LANDMARKS.LEFT_ANKLE] = ankle
  return pts
}

describe('Frontend Pose Engine & MET Calories', () => {
  it('rejects incomplete squats, persists go_lower feedback, and counts front-view and full squats accurately', () => {
    const engine = new SquatPoseEngine()

    let shallowEndFeedback = ''
    for (const angle of [172, 148, 128, 125, 140, 165, 174]) {
      const res = engine.processLandmarks(makeSquatFrame(angle))
      shallowEndFeedback = res.feedbackCode
    }
    expect(engine.getCompletedReps()).toHaveLength(0)
    expect(shallowEndFeedback).toBe('go_lower')

    for (const angle of [172, 145, 115, 92, 85, 85, 118, 155, 172, 175]) {
      engine.processLandmarks(makeSquatFrame(angle, 12))
    }
    expect(engine.getCompletedReps()).toHaveLength(1)
    expect(engine.getAverageFormScore()).toBe(100)

    // Front-facing squat simulation: ankle stays still while hips drop vertically near knee level
    const frontStand = makeLandmarks(0.95)
    frontStand[POSE_LANDMARKS.LEFT_SHOULDER] = { x: 0.5, y: 0.25, z: 0, visibility: 0.95 }
    frontStand[POSE_LANDMARKS.LEFT_HIP] = { x: 0.5, y: 0.5, z: 0, visibility: 0.95 }
    frontStand[POSE_LANDMARKS.LEFT_KNEE] = { x: 0.5, y: 0.72, z: 0, visibility: 0.95 }
    frontStand[POSE_LANDMARKS.LEFT_ANKLE] = { x: 0.5, y: 0.94, z: 0, visibility: 0.95 }

    const frontDown = makeLandmarks(0.95)
    frontDown[POSE_LANDMARKS.LEFT_SHOULDER] = { x: 0.5, y: 0.45, z: 0, visibility: 0.95 }
    frontDown[POSE_LANDMARKS.LEFT_HIP] = { x: 0.5, y: 0.7, z: 0, visibility: 0.95 }
    frontDown[POSE_LANDMARKS.LEFT_KNEE] = { x: 0.5, y: 0.72, z: 0, visibility: 0.95 }
    frontDown[POSE_LANDMARKS.LEFT_ANKLE] = { x: 0.5, y: 0.94, z: 0, visibility: 0.95 }

    engine.processLandmarks(frontStand)
    engine.processLandmarks(frontDown)
    engine.processLandmarks(frontDown)
    engine.processLandmarks(frontDown)
    engine.processLandmarks(frontStand)
    engine.processLandmarks(frontStand)
    engine.processLandmarks(frontStand)
    expect(engine.getCompletedReps()).toHaveLength(2)
  })

  it('tracks push-up reps, detects back lean mistakes in squats, and flags incomplete pushups', () => {
    const squatEngine = new SquatPoseEngine()
    for (const angle of [172, 145, 115, 92, 85, 85, 118, 155, 172, 175]) {
      squatEngine.processLandmarks(makeSquatFrame(angle, 52))
    }
    const squatReps = squatEngine.getCompletedReps()
    expect(squatReps).toHaveLength(1)
    expect(squatReps[0].feedback_code).toBe('keep_back_straight')
    expect(squatReps[0].form_score).toBeLessThan(85)
    const engine = new PushupPoseEngine()
    for (const angle of [172, 145, 110, 88, 85, 85, 125, 165, 172, 175]) {
      engine.processLandmarks(makePushupFrame(angle, 138))
    }
    const reps = engine.getCompletedReps()
    expect(reps).toHaveLength(1)
    expect(reps[0].feedback_code).toBe('maintain_alignment')
    expect(reps[0].form_score).toBeLessThan(85)

    // Shallow push-up without reaching bottom holds complete_movement feedback
    let incompletePushupCode = ''
    for (const angle of [172, 145, 130, 125, 145, 165, 172]) {
      incompletePushupCode = engine.processLandmarks(makePushupFrame(angle, 175)).feedbackCode
    }
    expect(engine.getCompletedReps()).toHaveLength(1)
    expect(incompletePushupCode).toBe('complete_movement')
  })

  it('computes MET exercise calories correctly', () => {
    expect(estimateMetCalories(5.0, 70, 600)).toBe(61.3)
  })
})

describe('Regional Language Voice Coaching & Voice Commands', () => {
  it('returns localized coaching cues in Indian languages', () => {
    expect(getLocalizedCue('ta-IN', 'go_lower', 'Go lower')).toContain('கீழே')
    expect(getLocalizedCue('hi-IN', 'keep_back_straight', 'Keep back straight')).toContain('पीठ')
    expect(getLocalizedCue('te-IN', 'good_posture', 'Good')).toContain('మంచి')
    expect(getLocalizedCue('kn-IN', 'good_posture', 'Good')).toContain('ಉತ್ತಮ')
    expect(getLocalizedCue('ml-IN', 'good_posture', 'Good')).toContain('നല്ല')
  })

  it('formats regional rep announcements using native number words', () => {
    expect(formatRepAnnouncement(1, 'ta-IN', 'நல்ல நிலை. தொடருங்கள்.')).toBe(
      'ஒன்று. நல்ல நிலை. தொடருங்கள்.',
    )
    expect(formatRepAnnouncement(3, 'ta-IN', 'நல்ல நிலை. தொடருங்கள்.')).toBe(
      'மூன்று. நல்ல நிலை. தொடருங்கள்.',
    )
    expect(formatRepAnnouncement(25, 'ta-IN', 'நல்ல நிலை.')).toBe(
      'எண்ணிக்கை 25. நல்ல நிலை.',
    )
    expect(formatRepAnnouncement(2, 'hi-IN', 'बहुत बढ़िया मुद्रा।')).toBe(
      'दो. बहुत बढ़िया मुद्रा।',
    )
    expect(formatRepAnnouncement(2, 'en-IN', 'Good posture.')).toBe('2. Good posture.')
  })

  it('parses multilingual voice commands across English and regional languages', () => {
    expect(parseVoiceCommand('Start workout')).toBe('start')
    expect(parseVoiceCommand('தொடங்கு')).toBe('start')
    expect(parseVoiceCommand('ஆரம்பி!')).toBe('start')
    expect(parseVoiceCommand('ஸ்டார்ட்')).toBe('start')
    expect(parseVoiceCommand('शुरू करो')).toBe('start')
    expect(parseVoiceCommand('நிறுத்துங்கள்.')).toBe('pause')
    expect(parseVoiceCommand('தொடருங்கள்')).toBe('resume')
    expect(parseVoiceCommand('முடிந்தது')).toBe('finish')
    expect(parseVoiceCommand('ஸ்குவாட்')).toBe('select_squat')
    expect(parseVoiceCommand('புஷ் அப்')).toBe('select_pushup')
    expect(parseVoiceCommand('నెమ్మదిగా ఆపు pause')).toBe('pause')
    expect(parseVoiceCommand('ನಿಲ್ಲಿಸಿ')).toBe('pause')
    expect(parseVoiceCommand('Finish and save')).toBe('finish')
    expect(parseVoiceCommand('പൂർത്തിയാക്കുക')).toBe('finish')
    expect(parseVoiceCommand('Switch to push-ups')).toBe('select_pushup')
    expect(parseVoiceCommand('random unrelated words')).toBeNull()
  })
})
