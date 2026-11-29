#include "Aircraft/ArcadeFlightModel.h"

double FArcadeFlightModel::BankDeg(const FQuat& Orientation, const FVector& Up)
{
	// Right wing below the horizon means a positive (right) bank.
	const double RightDotUp = FVector::DotProduct(Orientation.GetRightVector(), Up);
	return FMath::RadiansToDegrees(FMath::Asin(FMath::Clamp(-RightDotUp, -1.0, 1.0)));
}

double FArcadeFlightModel::PitchDeg(const FQuat& Orientation, const FVector& Up)
{
	const double ForwardDotUp = FVector::DotProduct(Orientation.GetForwardVector(), Up);
	return FMath::RadiansToDegrees(FMath::Asin(FMath::Clamp(ForwardDotUp, -1.0, 1.0)));
}

FVector FArcadeFlightModel::Step(const FArcadeFlightParams& P, FArcadeFlightState& S,
	const FArcadeFlightInput& In, const FVector& Up, double Dt)
{
	Dt = FMath::Clamp(Dt, 0.0, 0.1);

	// Throttle and speed.
	S.Throttle = FMath::Clamp(S.Throttle + In.Throttle * P.ThrottleRate * Dt, 0.0, 1.0);
	const double TargetSpeed = FMath::Lerp(P.MinThrottleSpeed, P.MaxThrottleSpeed, S.Throttle);
	const double ClimbSine = FVector::DotProduct(S.Orientation.GetForwardVector(), Up);
	S.Speed += ((TargetSpeed - S.Speed) * P.SpeedResponse - Gravity * P.GravityAlongPath * ClimbSine) * Dt;
	S.Speed = FMath::Clamp(S.Speed, 0.0, P.MaxThrottleSpeed * 1.4);

	// Control authority grows with airspeed.
	const double Authority = FMath::Clamp(S.Speed / P.FullAuthoritySpeed, 0.15, 1.0);
	double PitchRate = FMath::Clamp(In.Pitch, -1.0, 1.0) * P.PitchRateDeg * Authority;
	double RollRate = FMath::Clamp(In.Roll, -1.0, 1.0) * P.RollRateDeg * Authority;
	const double YawRate = FMath::Clamp(In.Yaw, -1.0, 1.0) * P.YawRateDeg * Authority;

	const double Bank = BankDeg(S.Orientation, Up);
	if (FMath::Abs(In.Roll) < 0.05)
	{
		RollRate -= Bank * P.AutoLevelRate;
	}

	// Stall: the nose drops toward the ground, proportional to how far below stall speed we are.
	const double StallDeficit = FMath::Clamp((P.StallSpeed - S.Speed) / P.StallSpeed, 0.0, 1.0);
	if (StallDeficit > 0.0)
	{
		const double NoseDownDeg = PitchDeg(S.Orientation, Up) + 60.0; // aim ~60 deg nose down
		PitchRate -= FMath::Clamp(NoseDownDeg, 0.0, 90.0) * 1.5 * StallDeficit;
	}

	// Coordinated turn: bank produces a yaw rate about the sky axis, omega = g * tan(bank) / v.
	const double BankRad = FMath::DegreesToRadians(FMath::Clamp(Bank, -80.0, 80.0));
	const double TurnRateRad = Gravity * FMath::Tan(BankRad) / FMath::Max(S.Speed, 15.0);

	// Pitch/yaw/roll are body-frame rotations; the coordinated turn is about world Up.
	const FQuat LocalDelta(FRotator(PitchRate * Dt, YawRate * Dt, RollRate * Dt));
	const FQuat TurnDelta(Up, TurnRateRad * Dt);
	S.Orientation = (TurnDelta * S.Orientation * LocalDelta).GetNormalized();

	// Velocity along the nose, plus a sink rate when the wings can't hold us up.
	const double SinkRate = StallDeficit * 25.0;
	return S.Orientation.GetForwardVector() * S.Speed - Up * SinkRate;
}
