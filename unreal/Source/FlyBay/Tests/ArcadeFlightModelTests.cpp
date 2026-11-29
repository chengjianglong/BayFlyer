#include "Aircraft/ArcadeFlightModel.h"
#include "World/BayGeo.h"
#include "Misc/AutomationTest.h"

#if WITH_DEV_AUTOMATION_TESTS

namespace
{
	void Simulate(const FArcadeFlightParams& P, FArcadeFlightState& S, const FArcadeFlightInput& In, double Seconds)
	{
		const double Dt = 1.0 / 60.0;
		for (double T = 0.0; T < Seconds; T += Dt)
		{
			FArcadeFlightModel::Step(P, S, In, FVector::UpVector, Dt);
		}
	}
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FFlightFullThrottleTest, "FlyBay.Flight.FullThrottleReachesMaxSpeed",
	EAutomationTestFlags::EditorContext | EAutomationTestFlags::EngineFilter)
bool FFlightFullThrottleTest::RunTest(const FString&)
{
	FArcadeFlightParams P;
	FArcadeFlightState S;
	S.Throttle = 1.0;
	Simulate(P, S, FArcadeFlightInput(), 30.0);
	TestTrue(TEXT("Speed within 5% of max"), FMath::IsNearlyEqual(S.Speed, P.MaxThrottleSpeed, P.MaxThrottleSpeed * 0.05));
	TestTrue(TEXT("Stays roughly level"), FMath::Abs(FArcadeFlightModel::PitchDeg(S.Orientation, FVector::UpVector)) < 2.0);
	return true;
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FFlightAutoLevelTest, "FlyBay.Flight.WingsAutoLevel",
	EAutomationTestFlags::EditorContext | EAutomationTestFlags::EngineFilter)
bool FFlightAutoLevelTest::RunTest(const FString&)
{
	FArcadeFlightParams P;
	FArcadeFlightState S;
	S.Orientation = FQuat(FRotator(0.0, 0.0, 45.0));
	Simulate(P, S, FArcadeFlightInput(), 8.0);
	TestTrue(TEXT("Bank back near zero"), FMath::Abs(FArcadeFlightModel::BankDeg(S.Orientation, FVector::UpVector)) < 3.0);
	return true;
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FFlightBankTurnsTest, "FlyBay.Flight.BankProducesTurn",
	EAutomationTestFlags::EditorContext | EAutomationTestFlags::EngineFilter)
bool FFlightBankTurnsTest::RunTest(const FString&)
{
	FArcadeFlightParams P;
	FArcadeFlightState S;
	FArcadeFlightInput RollRight;
	RollRight.Roll = 1.0;
	Simulate(P, S, RollRight, 0.4); // roll into a right bank
	TestTrue(TEXT("Banked right"), FArcadeFlightModel::BankDeg(S.Orientation, FVector::UpVector) > 20.0);
	Simulate(P, S, FArcadeFlightInput(), 0.5);
	TestTrue(TEXT("Heading moved right (yaw increased)"), S.Orientation.Rotator().Yaw > 1.0);
	return true;
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FFlightStallTest, "FlyBay.Flight.StallDropsNose",
	EAutomationTestFlags::EditorContext | EAutomationTestFlags::EngineFilter)
bool FFlightStallTest::RunTest(const FString&)
{
	FArcadeFlightParams P;
	FArcadeFlightState S;
	S.Speed = 15.0;
	S.Throttle = 0.0;
	S.Orientation = FQuat(FRotator(30.0, 0.0, 0.0));
	FArcadeFlightInput In;
	const FVector V = FArcadeFlightModel::Step(P, S, In, FVector::UpVector, 1.0 / 60.0);
	Simulate(P, S, In, 1.5);
	TestTrue(TEXT("Nose dropped below the horizon"), FArcadeFlightModel::PitchDeg(S.Orientation, FVector::UpVector) < 0.0);
	TestTrue(TEXT("Sinking while stalled"), V.Z < 15.0 * FMath::Sin(FMath::DegreesToRadians(30.0)));
	return true;
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FBayGeoGeoidTest, "FlyBay.Geo.MslEllipsoidRoundTrip",
	EAutomationTestFlags::EditorContext | EAutomationTestFlags::EngineFilter)
bool FBayGeoGeoidTest::RunTest(const FString&)
{
	TestEqual(TEXT("Round trip"), BayGeo::EllipsoidToMsl(BayGeo::MslToEllipsoid(250.0)), 250.0);
	TestTrue(TEXT("All spawn points inside the Bay box"), BayGeo::SpawnPoints().ContainsByPredicate(
		[](const FBaySpawnPoint& P) { return P.Latitude < 37.2 || P.Latitude > 38.1; }) == false);
	return true;
}

#endif
