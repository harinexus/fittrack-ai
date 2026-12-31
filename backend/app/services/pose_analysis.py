from dataclasses import dataclass, field
import numpy as np

# MediaPipe 33-landmark indices
LEFT_SHOULDER = 11
RIGHT_SHOULDER = 12
LEFT_HIP = 23
RIGHT_HIP = 24
LEFT_KNEE = 25
RIGHT_KNEE = 26
LEFT_ANKLE = 27
RIGHT_ANKLE = 28
LEFT_ELBOW = 13
RIGHT_ELBOW = 14
LEFT_WRIST = 15
RIGHT_WRIST = 16

MIN_VISIBILITY = 0.5

SQUAT_THRESHOLDS = {
    "standing_knee_angle_min": 160.0,
    "bottom_knee_angle_max": 95.0,
    "incomplete_turnaround_angle": 105.0,
    "max_torso_lean_deg": 45.0,
    "min_visibility": MIN_VISIBILITY,
}

PUSHUP_THRESHOLDS = {
    "top_elbow_angle_min": 155.0,
    "bottom_elbow_angle_max": 95.0,
    "incomplete_turnaround_angle": 105.0,
    "min_body_line_angle": 155.0,
    "min_visibility": MIN_VISIBILITY,
}


@dataclass(frozen=True)
class LandmarkPoint:
    x: float
    y: float
    z: float = 0.0
    visibility: float = 1.0


@dataclass
class RepEvaluation:
    rep_number: int
    min_angle: float
    max_angle: float
    form_score: float
    feedback_code: str
    feedback_message: str


@dataclass
class FrameAnalysis:
    state: str
    primary_angle: float | None
    secondary_angle: float | None
    rep_count: int
    current_form_score: float
    feedback_code: str
    feedback_message: str
    body_visible: bool
    rep_completed: RepEvaluation | None = None


def calculate_angle_2d(a: LandmarkPoint, b: LandmarkPoint, c: LandmarkPoint) -> float:
    """Compute interior angle ABC in degrees [0, 180] using NumPy vectors."""
    ba = np.array([a.x - b.x, a.y - b.y], dtype=np.float64)
    bc = np.array([c.x - b.x, c.y - b.y], dtype=np.float64)
    norm_product = float(np.linalg.norm(ba) * np.linalg.norm(bc))
    if norm_product < 1e-8:
        return 0.0
    cosine = float(np.clip(np.dot(ba, bc) / norm_product, -1.0, 1.0))
    return round(float(np.degrees(np.arccos(cosine))), 2)


def calculate_vertical_lean_deg(shoulder: LandmarkPoint, hip: LandmarkPoint) -> float:
    """Compute forward torso lean from vertical axis in degrees [0, 90]."""
    dx = abs(shoulder.x - hip.x)
    dy = abs(shoulder.y - hip.y)
    if dx < 1e-8 and dy < 1e-8:
        return 0.0
    angle_rad = float(np.arctan2(dx, max(dy, 1e-6)))
    return round(float(np.degrees(angle_rad)), 2)


def _pick_more_visible_side(
    landmarks: list[LandmarkPoint],
    left_indices: tuple[int, ...],
    right_indices: tuple[int, ...],
) -> tuple[list[LandmarkPoint], float]:
    left_pts = [landmarks[i] for i in left_indices]
    right_pts = [landmarks[i] for i in right_indices]
    left_vis = min(pt.visibility for pt in left_pts)
    right_vis = min(pt.visibility for pt in right_pts)
    if left_vis >= right_vis:
        return left_pts, left_vis
    return right_pts, right_vis


@dataclass
class SquatAnalyzer:
    """Deterministic Squat state machine & posture analyzer mirroring frontend logic."""

    state: str = "standing"
    rep_count: int = 0
    smoothed_angle: float | None = None
    rep_min_angle: float = 180.0
    rep_max_angle: float = 0.0
    worst_torso_lean: float = 0.0
    reached_depth: bool = False
    completed_reps: list[RepEvaluation] = field(default_factory=list)

    def process_landmarks(self, landmarks: list[LandmarkPoint]) -> FrameAnalysis:
        if len(landmarks) < 29:
            return FrameAnalysis(
                state=self.state,
                primary_angle=None,
                secondary_angle=None,
                rep_count=self.rep_count,
                current_form_score=0.0,
                feedback_code="low_visibility",
                feedback_message="Position full body in camera view with good lighting.",
                body_visible=False,
            )

        pts, min_vis = _pick_more_visible_side(
            landmarks,
            (LEFT_SHOULDER, LEFT_HIP, LEFT_KNEE, LEFT_ANKLE),
            (RIGHT_SHOULDER, RIGHT_HIP, RIGHT_KNEE, RIGHT_ANKLE),
        )
        if min_vis < SQUAT_THRESHOLDS["min_visibility"]:
            return FrameAnalysis(
                state=self.state,
                primary_angle=None,
                secondary_angle=None,
                rep_count=self.rep_count,
                current_form_score=0.0,
                feedback_code="low_visibility",
                feedback_message="Position full body in camera view with good lighting.",
                body_visible=False,
            )

        shoulder, hip, knee, ankle = pts
        raw_knee = calculate_angle_2d(hip, knee, ankle)
        torso_lean = calculate_vertical_lean_deg(shoulder, hip)

        if self.smoothed_angle is None:
            knee_angle = raw_knee
        else:
            knee_angle = round(0.55 * raw_knee + 0.45 * self.smoothed_angle, 2)
        self.smoothed_angle = knee_angle

        feedback_code = "good_posture"
        feedback_message = "Good posture."
        form_score = 100.0
        rep_eval: RepEvaluation | None = None

        if torso_lean > SQUAT_THRESHOLDS["max_torso_lean_deg"]:
            penalty = min(35.0, (torso_lean - SQUAT_THRESHOLDS["max_torso_lean_deg"]) * 1.4)
            form_score = round(max(45.0, 100.0 - penalty), 1)
            feedback_code = "keep_back_straight"
            feedback_message = "Keep your back straight."

        if self.state == "standing":
            if knee_angle < SQUAT_THRESHOLDS["standing_knee_angle_min"] - 12.0:
                self.state = "descending"
                self.rep_min_angle = knee_angle
                self.rep_max_angle = knee_angle
                self.worst_torso_lean = torso_lean
                self.reached_depth = False
        elif self.state in ("descending", "bottom", "ascending"):
            self.rep_min_angle = min(self.rep_min_angle, knee_angle)
            self.rep_max_angle = max(self.rep_max_angle, knee_angle)
            self.worst_torso_lean = max(self.worst_torso_lean, torso_lean)

            if knee_angle <= SQUAT_THRESHOLDS["bottom_knee_angle_max"]:
                self.state = "bottom"
                self.reached_depth = True
            elif self.state == "bottom" and knee_angle > SQUAT_THRESHOLDS["bottom_knee_angle_max"] + 8.0:
                self.state = "ascending"

            if knee_angle >= SQUAT_THRESHOLDS["standing_knee_angle_min"]:
                if self.reached_depth:
                    self.rep_count += 1
                    rep_score = 100.0
                    rep_code = "good_posture"
                    rep_msg = "Good posture."
                    if self.worst_torso_lean > SQUAT_THRESHOLDS["max_torso_lean_deg"]:
                        rep_score = round(
                            max(
                                50.0,
                                100.0
                                - min(
                                    35.0,
                                    (self.worst_torso_lean - SQUAT_THRESHOLDS["max_torso_lean_deg"])
                                    * 1.4,
                                ),
                            ),
                            1,
                        )
                        rep_code = "keep_back_straight"
                        rep_msg = "Keep your back straight."
                    rep_eval = RepEvaluation(
                        rep_number=self.rep_count,
                        min_angle=round(self.rep_min_angle, 1),
                        max_angle=round(self.rep_max_angle, 1),
                        form_score=rep_score,
                        feedback_code=rep_code,
                        feedback_message=rep_msg,
                    )
                    self.completed_reps.append(rep_eval)
                    feedback_code = rep_code
                    feedback_message = rep_msg
                    form_score = rep_score
                else:
                    # Returned to standing without sufficient squat depth -> do not count
                    feedback_code = "go_lower"
                    feedback_message = "Go a little lower."
                    form_score = 60.0

                self.state = "standing"
                self.reached_depth = False
                self.rep_min_angle = 180.0
                self.rep_max_angle = 0.0
                self.worst_torso_lean = 0.0
            elif not self.reached_depth and self.state == "descending" and knee_angle < 130.0:
                if feedback_code == "good_posture":
                    feedback_code = "go_lower"
                    feedback_message = "Go a little lower."

        return FrameAnalysis(
            state=self.state,
            primary_angle=knee_angle,
            secondary_angle=torso_lean,
            rep_count=self.rep_count,
            current_form_score=form_score,
            feedback_code=feedback_code,
            feedback_message=feedback_message,
            body_visible=True,
            rep_completed=rep_eval,
        )


@dataclass
class PushupAnalyzer:
    """Deterministic Push-up state machine & body alignment analyzer."""

    state: str = "up"
    rep_count: int = 0
    smoothed_angle: float | None = None
    rep_min_angle: float = 180.0
    rep_max_angle: float = 0.0
    worst_alignment_angle: float = 180.0
    reached_depth: bool = False
    completed_reps: list[RepEvaluation] = field(default_factory=list)

    def process_landmarks(self, landmarks: list[LandmarkPoint]) -> FrameAnalysis:
        if len(landmarks) < 29:
            return FrameAnalysis(
                state=self.state,
                primary_angle=None,
                secondary_angle=None,
                rep_count=self.rep_count,
                current_form_score=0.0,
                feedback_code="low_visibility",
                feedback_message="Position full body sideways in camera view.",
                body_visible=False,
            )

        pts, min_vis = _pick_more_visible_side(
            landmarks,
            (LEFT_SHOULDER, LEFT_ELBOW, LEFT_WRIST, LEFT_HIP, LEFT_ANKLE),
            (RIGHT_SHOULDER, RIGHT_ELBOW, RIGHT_WRIST, RIGHT_HIP, RIGHT_ANKLE),
        )
        if min_vis < PUSHUP_THRESHOLDS["min_visibility"]:
            return FrameAnalysis(
                state=self.state,
                primary_angle=None,
                secondary_angle=None,
                rep_count=self.rep_count,
                current_form_score=0.0,
                feedback_code="low_visibility",
                feedback_message="Position full body sideways in camera view.",
                body_visible=False,
            )

        shoulder, elbow, wrist, hip, ankle = pts
        raw_elbow = calculate_angle_2d(shoulder, elbow, wrist)
        body_line = calculate_angle_2d(shoulder, hip, ankle)

        if self.smoothed_angle is None:
            elbow_angle = raw_elbow
        else:
            elbow_angle = round(0.55 * raw_elbow + 0.45 * self.smoothed_angle, 2)
        self.smoothed_angle = elbow_angle

        feedback_code = "good_posture"
        feedback_message = "Good posture."
        form_score = 100.0
        rep_eval: RepEvaluation | None = None

        if body_line < PUSHUP_THRESHOLDS["min_body_line_angle"]:
            penalty = min(35.0, (PUSHUP_THRESHOLDS["min_body_line_angle"] - body_line) * 1.4)
            form_score = round(max(45.0, 100.0 - penalty), 1)
            feedback_code = "maintain_alignment"
            feedback_message = "Maintain proper alignment."

        if self.state == "up":
            if elbow_angle < PUSHUP_THRESHOLDS["top_elbow_angle_min"] - 12.0:
                self.state = "descending"
                self.rep_min_angle = elbow_angle
                self.rep_max_angle = elbow_angle
                self.worst_alignment_angle = body_line
                self.reached_depth = False
        elif self.state in ("descending", "down", "ascending"):
            self.rep_min_angle = min(self.rep_min_angle, elbow_angle)
            self.rep_max_angle = max(self.rep_max_angle, elbow_angle)
            self.worst_alignment_angle = min(self.worst_alignment_angle, body_line)

            if elbow_angle <= PUSHUP_THRESHOLDS["bottom_elbow_angle_max"]:
                self.state = "down"
                self.reached_depth = True
            elif self.state == "down" and elbow_angle > PUSHUP_THRESHOLDS["bottom_elbow_angle_max"] + 8.0:
                self.state = "ascending"

            if elbow_angle >= PUSHUP_THRESHOLDS["top_elbow_angle_min"]:
                if self.reached_depth:
                    self.rep_count += 1
                    rep_score = 100.0
                    rep_code = "good_posture"
                    rep_msg = "Good posture."
                    if self.worst_alignment_angle < PUSHUP_THRESHOLDS["min_body_line_angle"]:
                        rep_score = round(
                            max(
                                50.0,
                                100.0
                                - min(
                                    35.0,
                                    (
                                        PUSHUP_THRESHOLDS["min_body_line_angle"]
                                        - self.worst_alignment_angle
                                    )
                                    * 1.4,
                                ),
                            ),
                            1,
                        )
                        rep_code = "maintain_alignment"
                        rep_msg = "Maintain proper alignment."
                    rep_eval = RepEvaluation(
                        rep_number=self.rep_count,
                        min_angle=round(self.rep_min_angle, 1),
                        max_angle=round(self.rep_max_angle, 1),
                        form_score=rep_score,
                        feedback_code=rep_code,
                        feedback_message=rep_msg,
                    )
                    self.completed_reps.append(rep_eval)
                    feedback_code = rep_code
                    feedback_message = rep_msg
                    form_score = rep_score
                else:
                    feedback_code = "complete_movement"
                    feedback_message = "Complete the movement."
                    form_score = 60.0

                self.state = "up"
                self.reached_depth = False
                self.rep_min_angle = 180.0
                self.rep_max_angle = 0.0
                self.worst_alignment_angle = 180.0

        return FrameAnalysis(
            state=self.state,
            primary_angle=elbow_angle,
            secondary_angle=body_line,
            rep_count=self.rep_count,
            current_form_score=form_score,
            feedback_code=feedback_code,
            feedback_message=feedback_message,
            body_visible=True,
            rep_completed=rep_eval,
        )
