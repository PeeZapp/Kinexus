-- Add Forearms as a catalogue category and fill null categories for known exercises.

-- Step A: move existing wrist/grip rows out of Biceps.
update public.exercises
set category = 'Forearms'
where category = 'Biceps'
  and name ~* '(wrist\s+(curl|extension|roller|circle)|wrist\s+roller|reverse\s+wrist|gripper|plate\s+pinch|hand\s+squeeze|forearm|pronation|supination)';

-- Step B: fill null categories (idempotent via category is null).

update public.exercises
set category = 'Back'
where id in (
  '594e473b-893a-5799-9967-52fad5e26ae6', -- Long-Pulley, Narrow
  '0ea8a61d-e8a4-53bc-b4da-51e43e017345', -- Pull Ups on Machine
  '87f865ac-b10e-516f-b45f-bb37fe458d21', -- Straight-arm Pull Down (bar Attachment)
  'b5048575-8585-52f8-aaec-5cb8336a6945', -- Straight-arm Pull Down (rope Attachment)
  'f3274744-6c86-52f8-a2bd-7d8052004c36', -- Horizontal traction isometry
  '6a0a5e5d-f41b-5175-be39-bdd3f48032a0', -- Recruitment Pulls
  '48719423-38fe-545e-b51f-bfba3365aa54', -- Remo maquina agarre estrecho
  '9804decb-38e7-50e6-b6be-75dce4fb2a47', -- Remo maquina agarre estrecho supino
  'fb263a6a-185c-531e-b5dc-8775404ea55a', -- Front Pull narrow
  '5c677da3-0b00-53de-9917-cec8b5e19824' -- Front pull wide
)
and category is null;

update public.exercises
set category = 'Cardio'
where id in (
  '916d6acc-d8c2-5a30-bfe7-850a089e2bc7', -- Ski Machine
  '916a6ce1-1a96-5916-8d0e-802851a7f3b4', -- Wall-Hold Rotation
  '9f8a1a6e-9a3a-5af2-b8fe-af784b7afb14', -- Kick with Board
  'afb674ef-51f2-5bd4-b5cd-10dd56137355', -- Recovery Bobbing
  '789ee41b-8e84-572d-bd01-6b675390b428' -- Talons fesses
)
and category is null;

update public.exercises
set category = 'Chest'
where id in (
  'e3c91c70-46c5-5a34-8c3d-98a4b28bb2f7', -- Neck Press
  '49691a9c-db42-5007-a6cf-e1a4a54c5a2e', -- Pause Bench
  '7d537248-af08-5638-a723-7e793fc077c2' -- Supino inclinado
)
and category is null;

update public.exercises
set category = 'Core'
where id in (
  'ebdb0267-d4f9-5a14-970e-2f3365148e6f', -- Core Rotation
  '716faa63-47c7-5226-8c31-80a5a2471cc4', -- L Hold
  'ed7e4c02-2379-53c9-ae5d-6f7e1bf20b9e', -- Rotary Torso Machine
  '2575d50a-e90c-5533-8f56-8aae67b65deb', -- Side Bends on Machine
  'f1f8f71d-9059-5e0e-9e8b-b4143227a7bc', -- Side Dumbbell Trunk Flexion
  '8c3de41b-6c7f-55d7-8534-54f432cd6dad', -- Trunk Rotation With Cable
  'c1443373-0dcf-59c9-8cbd-b929bf2c0e1a', -- W-Raise
  '2dfbb759-b688-5b23-8ede-7f110107ddcb', -- Front Wood Chop
  '72b49c13-5212-5b78-b479-59170c7053b7', -- Knieheben Beinhebemaschine
  '2226685c-e2da-5aed-bdec-b31a815c3d57', -- Crunches on Machine
  '7fac79da-1765-5d57-b8d3-c5ed89f94f46', -- Dynamic side hold
  '275912b0-57c3-537e-bd58-8b180cc82bcc' -- Knieheben Beinhebemaschine seitlich
)
and category is null;

update public.exercises
set category = 'Forearms'
where id in (
  '0a404a64-d7e0-5e5b-a1a7-3c2820c127d2', -- barbell palms down wrist curl over a bench
  '641c255a-55bf-5461-8f15-ac3708bff9e9', -- barbell palms up wrist curl over a bench
  'd2a3ca79-f92e-5134-ad9e-70ade06eed74', -- dumbbell over bench neutral wrist curl
  '3f4c1677-dc5c-5e29-b6d1-8a7e48f01451', -- dumbbell over bench reverse wrist curl
  'c3155b2c-6b54-528e-95a9-3fb6fe56115c', -- Dumbbell Over Bench Single-Arm Neutral Wrist Curl
  '391f9321-6d49-5fbd-850e-b16cc90eab57', -- Dumbbell Over Bench Single-Arm Reverse Wrist Curl
  'e6e75c70-55f7-5ecb-b26b-1c0fcde9a00a', -- Dumbbell Over Bench Single-Arm Wrist Curl
  'db016b87-8ad3-5128-9737-6f8536044d48', -- dumbbell over bench wrist curl
  '13e8afc1-065c-5efc-89c2-a7a4a2a374fc', -- Palms-Down Dumbbell Wrist Curl Over A Bench
  'ffb7f41d-f340-5a43-b69b-19fc940ca453', -- Palms-Up Dumbbell Wrist Curl Over A Bench
  '35f6e3ce-60dd-527f-aa7c-7a47534ba836', -- DB Wrist Extension
  '18d98ee4-b476-51f2-9a18-b24e565a3d9f', -- dumbbell lying pronation
  '98514d81-18ae-55cd-848e-ea870d2e094e', -- dumbbell lying pronation on floor
  '06c30b61-e4b4-52c9-94e8-f2424c0e97bb', -- dumbbell lying supination
  '5951174c-5956-5232-b4c3-ae20d52e9051', -- dumbbell lying supination on floor
  '58e0890f-82ba-59fb-8e9d-ab4a0bd37729', -- Dumbbell Seated Single-Arm Rotate
  '43a543aa-d13b-5696-95a1-0def45685a84', -- Machine Gripper Hands
  '30b21179-8412-5048-bb47-8c9e591c83c6', -- Plate Pinch
  'f537c5a5-efd9-5c76-a2af-977f1e6cc465', -- Plate Pinch Hold
  'cfbb2265-cfb0-5ee0-b6ab-facf93ee69c0', -- Standing Olympic Plate Hand Squeeze
  'ae4764b5-c6d7-58fd-9295-4a4b79a414fb', -- weighted standing hand squeeze
  '7ff9b526-5dc2-5f00-b34d-ad1202f864c6', -- Wrist Roller
  'b350d885-2be7-532c-9756-82f6f37df90d', -- wrist rollerer
  '6e500d55-ba91-5cf6-8fdb-0909fc1bdaed', -- Palms-Down Wrist Curl Over A Bench
  'a6045005-6d17-5bf8-8efc-780d8dc4f413', -- FlexBar Wrist Extension
  '4f236933-8a90-507a-9d06-e69d72f59018', -- wrist circles
  '9f6b35db-e396-5943-bf31-c7a62ae4786a' -- Bus Drivers
)
and category is null;

update public.exercises
set category = 'Full Body'
where id in (
  '47906144-09ca-52fa-b21d-51f79aa7449d', -- Bear crawl pull through
  'd6789433-36d4-5d48-b595-341c9ca25099', -- Dumbbell farmer's carry
  '6360ee3b-d977-5ea7-9c9c-f05fcee31067', -- Dumbbell Hang Power Cleans
  '5dab3a53-0bb4-567e-acdb-1cde2c5cc56a', -- Suitcase Carry
  '58702328-fb08-5495-8ad8-3b77a194581c' -- walking bridge
)
and category is null;

update public.exercises
set category = 'Glutes'
where id in (
  '1ebef601-e3b3-5cc0-8b59-604b996d8657', -- Hip Bridge
  '41aa24dc-ae14-5e10-8526-4cf132d69a9f', -- Hip Raise, Lying
  '4ac35bef-a186-53f3-9ac7-17289a8cc022' -- Fire Hydrant Circles
)
and category is null;

update public.exercises
set category = 'Legs'
where id in (
  '1634dac1-3808-5304-802c-e2c3b0cd10ff' -- Pendular hack
)
and category is null;

update public.exercises
set category = 'Mobility'
where id in (
  'fb089fd3-49c5-5f69-9614-1c291927b461', -- Blackroll
  'a56bcc3e-3c45-52bf-bd04-080bf0f232bb' -- Exercise Band Dorsiflexion
)
and category is null;

update public.exercises
set category = 'Plyometrics'
where id in (
  'ca7a9d63-7d69-5bcf-a0f2-9d8d2b946b80' -- Lateral Push Off
)
and category is null;

update public.exercises
set category = 'Shoulders'
where id in (
  '0f29bd52-07d6-5147-ad29-e3b225c99fb9', -- lento avanti seduto
  '215ed785-6204-51a4-872f-6c142f8ff8ff', -- Seated Dumbbell Side Lateral
  'c3a79ef2-8dde-5d4e-ad15-0d5f5dab7754', -- Butterfly Reverse
  '0052e182-1916-58a2-906b-b3ccf8a176d3', -- Pin OHP
  '96b00ea9-ac44-5af2-9b85-1ead5397b804', -- Push OHP
  '12f40ca0-3fc1-5f42-b95c-a19ff98b57ed', -- Side-lying External Rotation
  'f82cc2d1-40ba-5b4a-86bf-f0a5f372103c', -- Lying Rotator Cuff Exercise
  '453dacf9-568a-52a4-a9d6-d219160e415c' -- Cross-Body Cable Y-Raise
)
and category is null;

-- 12 rows are deliberately left null (7 genuinely unclear: Dumbbells on Scott Machine, Hercules Pillars, Parallel Bar Hold, Pelvic Endurance Hold, Pullback, Wall Drills, Upper Back; 5 not exercises: meditation, Rest, 3 Kegels).
