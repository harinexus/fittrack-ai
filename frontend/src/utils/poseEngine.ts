import type { NormalizedLandmark } from '@mediapipe/tasks-vision'
import type { ExerciseRecordInput } from '../types/workout'

export const POSE_LANDMARKS = {
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
} as const

export const MIN_LANDMARK_VISIBILITY = 0.5
const CORE_VISIBILITY_THRESHOLD = 0.35
const DISTAL_VISIBILITY_THRESHOLD = 0.25

export interface FrameAnalysis {
  state: string
  primaryAngle: number | null
  secondaryAngle: number | null
  repCount: number
  currentFormScore: number
  feedbackCode: string
  feedbackMessage: string
  bodyVisible: boolean
  repCompleted: ExerciseRecordInput | null
  feedbackUrgent?: boolean
}

export interface ExercisePoseEngine {
  processLandmarks(landmarks: NormalizedLandmark[]): FrameAnalysis
  getCompletedReps(): ExerciseRecordInput[]
  getAverageFormScore(): number
  reset(): void
}

interface HeldFeedback {
  code: string
  message: string
  score: number
  framesRemaining: number
}

export function calculateAngle2D(
  a: NormalizedLandmark,
  b: NormalizedLandmark,
  c: NormalizedLandmark,
): number {
  const bax = a.x - b.x
  const bay = a.y - b.y
  const bcx = c.x - b.x
  const bcy = c.y - b.y
  const normA = Math.hypot(bax, bay)
  const normC = Math.hypot(bcx, bcy)
  if (normA < 1e-6 || normC < 1e-6) return 0
  const cosine = Math.min(1, Math.max(-1, (bax * bcx + bay * bcy) / (normA * normC)))
  return Number(((Math.acos(cosine) * 180) / Math.PI).toFixed(1))
}

export function calculateVerticalLeanDeg(
  shoulder: NormalizedLandmark,
  hip: NormalizedLandmark,
): number {
  const dx = Math.abs(shoulder.x - hip.x)
  const dy = Math.abs(shoulder.y - hip.y)
  if (dx < 1e-6 && dy < 1e-6) return 0
  const radians = Math.atan2(dx, Math.max(dy, 1e-5))
  return Number(((radians * 180) / Math.PI).toFixed(1))
}

export function estimateMetCalories(
  metValue: number,
  weightKg: number | null | undefined,
  durationSeconds: number,
): number {
  if (durationSeconds <= 0 || metValue <= 0) return 0
  const effectiveWeight = weightKg && weightKg > 0 ? weightKg : 65
  const minutes = durationSeconds / 60
  return Number(((metValue * 3.5 * effectiveWeight) / 200 * minutes).toFixed(1))
}

function pickBestSide(
  landmarks: NormalizedLandmark[],
  leftCore: number[],
  rightCore: number[],
  leftDistal?: number,
  rightDistal?: number,
): {
  corePoints: NormalizedLandmark[]
  distalPoint: NormalizedLandmark | null
  coreMinVisibility: number
  distalVisibility: number
} {
  const lPts = leftCore.map((idx) => landmarks[idx])
  const rPts = rightCore.map((idx) => landmarks[idx])
  const lMin = Math.min(...lPts.map((pt) => pt.visibility ?? 0))
  const rMin = Math.min(...rPts.map((pt) => pt.visibility ?? 0))
  const lAvg = lPts.reduce((acc, pt) => acc + (pt.visibility ?? 0), 0) / lPts.length
  const rAvg = rPts.reduce((acc, pt) => acc + (pt.visibility ?? 0), 0) / rPts.length

  const useLeft = lMin > rMin || (lMin === rMin && lAvg >= rAvg)
  const distalIdx = useLeft ? leftDistal : rightDistal
  const distalPoint = distalIdx !== undefined ? landmarks[distalIdx] : null

  return {
    corePoints: useLeft ? lPts : rPts,
    distalPoint,
    coreMinVisibility: useLeft ? lMin : rMin,
    distalVisibility: distalPoint?.visibility ?? 0,
  }
}

export class SquatPoseEngine implements ExercisePoseEngine {
  private state = 'standing'
  private repCount = 0
  private smoothedAngle: number | null = null
  private repMinAngle = 180
  private repMaxAngle = 0
  private worstTorsoLean = 0
  private sawCollapsedChest = false
  private reachedDepth = false
  private stallFrames = 0
  private heldFeedback: HeldFeedback | null = null
  private completedReps: ExerciseRecordInput[] = []

  reset(): void {
    this.state = 'standing'
    this.repCount = 0
    this.smoothedAngle = null
    this.repMinAngle = 180
    this.repMaxAngle = 0
    this.worstTorsoLean = 0
    this.sawCollapsedChest = false
    this.reachedDepth = false
    this.stallFrames = 0
    this.heldFeedback = null
    this.completedReps = []
  }

  getCompletedReps(): ExerciseRecordInput[] {
    return [...this.completedReps]
  }

  getAverageFormScore(): number {
    if (this.completedReps.length === 0) return 0
    const sum = this.completedReps.reduce((acc, r) => acc + r.form_score, 0)
    return Number((sum / this.completedReps.length).toFixed(1))
  }

  processLandmarks(landmarks: NormalizedLandmark[]): FrameAnalysis {
    if (landmarks.length < 29) {
      return {
        state: this.state,
        primaryAngle: null,
        secondaryAngle: null,
        repCount: this.repCount,
        currentFormScore: 0,
        feedbackCode: 'low_visibility',
        feedbackMessage: 'Position full body in camera view with good lighting.',
        bodyVisible: false,
        repCompleted: null,
      }
    }

    const { corePoints, distalPoint, coreMinVisibility, distalVisibility } =
      pickBestSide(
        landmarks,
        [
          POSE_LANDMARKS.LEFT_SHOULDER,
          POSE_LANDMARKS.LEFT_HIP,
          POSE_LANDMARKS.LEFT_KNEE,
        ],
        [
          POSE_LANDMARKS.RIGHT_SHOULDER,
          POSE_LANDMARKS.RIGHT_HIP,
          POSE_LANDMARKS.RIGHT_KNEE,
        ],
        POSE_LANDMARKS.LEFT_ANKLE,
        POSE_LANDMARKS.RIGHT_ANKLE,
      )

    if (
      coreMinVisibility < CORE_VISIBILITY_THRESHOLD ||
      !distalPoint ||
      distalVisibility < DISTAL_VISIBILITY_THRESHOLD
    ) {
      return {
        state: this.state,
        primaryAngle: null,
        secondaryAngle: null,
        repCount: this.repCount,
        currentFormScore: 0,
        feedbackCode: 'low_visibility',
        feedbackMessage: 'Position full body in camera view with good lighting.',
        bodyVisible: false,
        repCompleted: null,
      }
    }

    const [shoulder, hip, knee] = corePoints
    const ankle = distalPoint
    const rawKnee2D = calculateAngle2D(hip, knee, ankle)
    const shinLen = Math.hypot(ankle.x - knee.x, ankle.y - knee.y)
    let rawKnee = rawKnee2D
    if (shinLen > 0.03) {
      // Blend front-view vertical thigh compression ratio so head-on webcam squats
      // still measure depth accurately alongside side-profile 2D knee angle.
      const ratio = Math.max(-0.5, Math.min(1, (knee.y - hip.y) / shinLen))
      const frontApproxAngle = Number((180 - (Math.acos(ratio) * 180) / Math.PI).toFixed(1))
      rawKnee = Math.min(rawKnee2D, frontApproxAngle)
    }

    const torsoLean = calculateVerticalLeanDeg(shoulder, hip)
    const chestCollapsed =
      shinLen > 0.04 && hip.y - shoulder.y < 0.52 * shinLen

    const kneeAngle =
      this.smoothedAngle === null
        ? rawKnee
        : Number((0.62 * rawKnee + 0.38 * this.smoothedAngle).toFixed(1))
    this.smoothedAngle = kneeAngle

    let feedbackCode = 'good_posture'
    let feedbackMessage = 'Good posture.'
    let formScore = 100
    let repCompleted: ExerciseRecordInput | null = null
    let feedbackUrgent = false

    if (torsoLean > 43 || chestCollapsed) {
      const effectiveLean = Math.max(torsoLean, chestCollapsed ? 54 : torsoLean)
      const penalty = Math.min(35, (effectiveLean - 43) * 1.8)
      formScore = Number(Math.max(45, 100 - penalty).toFixed(1))
      feedbackCode = 'keep_back_straight'
      feedbackMessage = 'Keep your back straight.'
    }

    if (this.state === 'standing') {
      if (kneeAngle < 146) {
        this.heldFeedback = null
        this.state = 'descending'
        this.repMinAngle = kneeAngle
        this.repMaxAngle = kneeAngle
        this.worstTorsoLean = torsoLean
        this.sawCollapsedChest = chestCollapsed
        this.reachedDepth = false
        this.stallFrames = 0
      } else if (this.heldFeedback && this.heldFeedback.framesRemaining > 0) {
        feedbackCode = this.heldFeedback.code
        feedbackMessage = this.heldFeedback.message
        formScore = this.heldFeedback.score
        feedbackUrgent = true
        this.heldFeedback.framesRemaining -= 1
        if (this.heldFeedback.framesRemaining <= 0) {
          this.heldFeedback = null
        }
      }
    } else {
      this.repMinAngle = Math.min(this.repMinAngle, kneeAngle)
      this.repMaxAngle = Math.max(this.repMaxAngle, kneeAngle)
      this.worstTorsoLean = Math.max(this.worstTorsoLean, torsoLean)
      this.sawCollapsedChest = this.sawCollapsedChest || chestCollapsed

      if (kneeAngle <= 100) {
        this.state = 'bottom'
        this.reachedDepth = true
        this.stallFrames = 0
      } else if (this.state === 'bottom' && kneeAngle > 105) {
        this.state = 'ascending'
        this.stallFrames = 0
      } else if (this.state === 'ascending') {
        this.stallFrames += 1
      }

      if (kneeAngle >= 158) {
        if (this.reachedDepth) {
          this.repCount += 1
          let repScore = 100
          let repCode = 'good_posture'
          let repMsg = 'Good posture.'
          if (this.worstTorsoLean > 43 || this.sawCollapsedChest) {
            const effectiveWorst = Math.max(
              this.worstTorsoLean,
              this.sawCollapsedChest ? 54 : this.worstTorsoLean,
            )
            repScore = Number(
              Math.max(50, 100 - Math.min(35, (effectiveWorst - 43) * 1.8)).toFixed(1),
            )
            repCode = 'keep_back_straight'
            repMsg = 'Keep your back straight.'
          }
          repCompleted = {
            rep_number: this.repCount,
            min_angle: Number(this.repMinAngle.toFixed(1)),
            max_angle: Number(this.repMaxAngle.toFixed(1)),
            form_score: repScore,
            feedback_code: repCode,
            feedback_message: repMsg,
          }
          this.completedReps.push(repCompleted)
          feedbackCode = repCode
          feedbackMessage = repMsg
          formScore = repScore
          this.heldFeedback = null
          feedbackUrgent = true
        } else if (this.repMinAngle <= 142) {
          feedbackCode = 'go_lower'
          feedbackMessage = 'Go a little lower.'
          formScore = 60
          feedbackUrgent = true
          this.heldFeedback = {
            code: 'go_lower',
            message: 'Go a little lower.',
            score: 60,
            framesRemaining: 24,
          }
        }

        this.state = 'standing'
        this.reachedDepth = false
        this.repMinAngle = 180
        this.repMaxAngle = 0
        this.worstTorsoLean = 0
        this.sawCollapsedChest = false
        this.stallFrames = 0
      } else if (this.reachedDepth && this.state === 'ascending' && this.stallFrames > 35) {
        if (feedbackCode === 'good_posture') {
          feedbackCode = 'complete_movement'
          feedbackMessage = 'Complete the movement.'
          formScore = 70
        }
      } else if (!this.reachedDepth && this.state === 'descending' && kneeAngle < 130) {
        if (feedbackCode === 'good_posture') {
          feedbackCode = 'go_lower'
          feedbackMessage = 'Go a little lower.'
        }
      }
    }

    return {
      state: this.state,
      primaryAngle: kneeAngle,
      secondaryAngle: torsoLean,
      repCount: this.repCount,
      currentFormScore: formScore,
      feedbackCode,
      feedbackMessage,
      bodyVisible: true,
      repCompleted,
      feedbackUrgent,
    }
  }
}

export class PushupPoseEngine implements ExercisePoseEngine {
  private state = 'up'
  private repCount = 0
  private smoothedAngle: number | null = null
  private repMinAngle = 180
  private repMaxAngle = 0
  private worstAlignment = 180
  private reachedDepth = false
  private stallFrames = 0
  private heldFeedback: HeldFeedback | null = null
  private completedReps: ExerciseRecordInput[] = []

  reset(): void {
    this.state = 'up'
    this.repCount = 0
    this.smoothedAngle = null
    this.repMinAngle = 180
    this.repMaxAngle = 0
    this.worstAlignment = 180
    this.reachedDepth = false
    this.stallFrames = 0
    this.heldFeedback = null
    this.completedReps = []
  }

  getCompletedReps(): ExerciseRecordInput[] {
    return [...this.completedReps]
  }

  getAverageFormScore(): number {
    if (this.completedReps.length === 0) return 0
    const sum = this.completedReps.reduce((acc, r) => acc + r.form_score, 0)
    return Number((sum / this.completedReps.length).toFixed(1))
  }

  processLandmarks(landmarks: NormalizedLandmark[]): FrameAnalysis {
    if (landmarks.length < 29) {
      return {
        state: this.state,
        primaryAngle: null,
        secondaryAngle: null,
        repCount: this.repCount,
        currentFormScore: 0,
        feedbackCode: 'low_visibility',
        feedbackMessage: 'Position full body sideways in camera view.',
        bodyVisible: false,
        repCompleted: null,
      }
    }

    const useLeftPrimary =
      Math.min(
        landmarks[POSE_LANDMARKS.LEFT_SHOULDER].visibility ?? 0,
        landmarks[POSE_LANDMARKS.LEFT_ELBOW].visibility ?? 0,
        landmarks[POSE_LANDMARKS.LEFT_WRIST].visibility ?? 0,
        landmarks[POSE_LANDMARKS.LEFT_HIP].visibility ?? 0,
      ) >=
      Math.min(
        landmarks[POSE_LANDMARKS.RIGHT_SHOULDER].visibility ?? 0,
        landmarks[POSE_LANDMARKS.RIGHT_ELBOW].visibility ?? 0,
        landmarks[POSE_LANDMARKS.RIGHT_WRIST].visibility ?? 0,
        landmarks[POSE_LANDMARKS.RIGHT_HIP].visibility ?? 0,
      )

    const shoulder =
      landmarks[
        useLeftPrimary
          ? POSE_LANDMARKS.LEFT_SHOULDER
          : POSE_LANDMARKS.RIGHT_SHOULDER
      ]
    const elbow =
      landmarks[
        useLeftPrimary ? POSE_LANDMARKS.LEFT_ELBOW : POSE_LANDMARKS.RIGHT_ELBOW
      ]
    const wrist =
      landmarks[
        useLeftPrimary ? POSE_LANDMARKS.LEFT_WRIST : POSE_LANDMARKS.RIGHT_WRIST
      ]
    const hip =
      landmarks[
        useLeftPrimary ? POSE_LANDMARKS.LEFT_HIP : POSE_LANDMARKS.RIGHT_HIP
      ]
    const knee =
      landmarks[
        useLeftPrimary ? POSE_LANDMARKS.LEFT_KNEE : POSE_LANDMARKS.RIGHT_KNEE
      ]
    const ankle =
      landmarks[
        useLeftPrimary ? POSE_LANDMARKS.LEFT_ANKLE : POSE_LANDMARKS.RIGHT_ANKLE
      ]

    const coreMinVisibility = Math.min(
      shoulder.visibility ?? 0,
      elbow.visibility ?? 0,
      wrist.visibility ?? 0,
      hip.visibility ?? 0,
    )

    if (coreMinVisibility < CORE_VISIBILITY_THRESHOLD) {
      return {
        state: this.state,
        primaryAngle: null,
        secondaryAngle: null,
        repCount: this.repCount,
        currentFormScore: 0,
        feedbackCode: 'low_visibility',
        feedbackMessage: 'Position full body sideways in camera view.',
        bodyVisible: false,
        repCompleted: null,
      }
    }

    const rawElbow = calculateAngle2D(shoulder, elbow, wrist)
    let bodyLine = 175
    if ((ankle.visibility ?? 0) >= DISTAL_VISIBILITY_THRESHOLD) {
      bodyLine = calculateAngle2D(shoulder, hip, ankle)
    } else if ((knee.visibility ?? 0) >= DISTAL_VISIBILITY_THRESHOLD) {
      bodyLine = calculateAngle2D(shoulder, hip, knee)
    }

    const elbowAngle =
      this.smoothedAngle === null
        ? rawElbow
        : Number((0.62 * rawElbow + 0.38 * this.smoothedAngle).toFixed(1))
    this.smoothedAngle = elbowAngle

    let feedbackCode = 'good_posture'
    let feedbackMessage = 'Good posture.'
    let formScore = 100
    let repCompleted: ExerciseRecordInput | null = null
    let feedbackUrgent = false

    if (bodyLine < 155) {
      const penalty = Math.min(35, (155 - bodyLine) * 1.4)
      formScore = Number(Math.max(45, 100 - penalty).toFixed(1))
      feedbackCode = 'maintain_alignment'
      feedbackMessage = 'Maintain proper alignment.'
    }

    if (this.state === 'up') {
      if (elbowAngle < 143) {
        this.heldFeedback = null
        this.state = 'descending'
        this.repMinAngle = elbowAngle
        this.repMaxAngle = elbowAngle
        this.worstAlignment = bodyLine
        this.reachedDepth = false
        this.stallFrames = 0
      } else if (this.heldFeedback && this.heldFeedback.framesRemaining > 0) {
        feedbackCode = this.heldFeedback.code
        feedbackMessage = this.heldFeedback.message
        formScore = this.heldFeedback.score
        feedbackUrgent = true
        this.heldFeedback.framesRemaining -= 1
        if (this.heldFeedback.framesRemaining <= 0) {
          this.heldFeedback = null
        }
      }
    } else {
      this.repMinAngle = Math.min(this.repMinAngle, elbowAngle)
      this.repMaxAngle = Math.max(this.repMaxAngle, elbowAngle)
      this.worstAlignment = Math.min(this.worstAlignment, bodyLine)

      if (elbowAngle <= 102) {
        this.state = 'down'
        this.reachedDepth = true
        this.stallFrames = 0
      } else if (this.state === 'down' && elbowAngle > 106) {
        this.state = 'ascending'
        this.stallFrames = 0
      } else if (this.state === 'ascending') {
        this.stallFrames += 1
      }

      if (elbowAngle >= 152) {
        if (this.reachedDepth) {
          this.repCount += 1
          let repScore = 100
          let repCode = 'good_posture'
          let repMsg = 'Good posture.'
          if (this.worstAlignment < 155) {
            repScore = Number(
              Math.max(50, 100 - Math.min(35, (155 - this.worstAlignment) * 1.4)).toFixed(1),
            )
            repCode = 'maintain_alignment'
            repMsg = 'Maintain proper alignment.'
          }
          repCompleted = {
            rep_number: this.repCount,
            min_angle: Number(this.repMinAngle.toFixed(1)),
            max_angle: Number(this.repMaxAngle.toFixed(1)),
            form_score: repScore,
            feedback_code: repCode,
            feedback_message: repMsg,
          }
          this.completedReps.push(repCompleted)
          feedbackCode = repCode
          feedbackMessage = repMsg
          formScore = repScore
          this.heldFeedback = null
          feedbackUrgent = true
        } else if (this.repMinAngle <= 138) {
          feedbackCode = 'complete_movement'
          feedbackMessage = 'Complete the movement.'
          formScore = 60
          feedbackUrgent = true
          this.heldFeedback = {
            code: 'complete_movement',
            message: 'Complete the movement.',
            score: 60,
            framesRemaining: 24,
          }
        }

        this.state = 'up'
        this.reachedDepth = false
        this.repMinAngle = 180
        this.repMaxAngle = 0
        this.worstAlignment = 180
        this.stallFrames = 0
      } else if (this.reachedDepth && this.state === 'ascending' && this.stallFrames > 35) {
        if (feedbackCode === 'good_posture') {
          feedbackCode = 'complete_movement'
          feedbackMessage = 'Complete the movement.'
          formScore = 70
        }
      } else if (!this.reachedDepth && this.state === 'descending' && elbowAngle < 126) {
        if (feedbackCode === 'good_posture') {
          feedbackCode = 'go_lower'
          feedbackMessage = 'Go a little lower.'
        }
      }
    }

    return {
      state: this.state,
      primaryAngle: elbowAngle,
      secondaryAngle: bodyLine,
      repCount: this.repCount,
      currentFormScore: formScore,
      feedbackCode,
      feedbackMessage,
      bodyVisible: true,
      repCompleted,
      feedbackUrgent,
    }
  }
}

export function createPoseEngine(exerciseSlug: string): ExercisePoseEngine {
  return exerciseSlug === 'pushup' ? new PushupPoseEngine() : new SquatPoseEngine()
}
