import User from '../models/User';
import Interview from '../models/Interview';
import { hashPassword } from '../utils/hashUtils';

export const seedDatabase = async () => {
  try {
    const adminEmail = 'hussnainmr07@gmail.com';
    const passwordHash = await hashPassword('password123');

    // Use findOneAndUpdate with upsert to guarantee the admin user exists and is configured correctly.
    const adminUser = await User.findOneAndUpdate(
      { email: adminEmail },
      {
        $set: {
          name: 'Hussnain',
          email: adminEmail,
          passwordHash: passwordHash,
          role: 'super-admin',
          companyName: 'HussnainTechVertex Pvt Ltd.',
          companyLogo: 'https://aistudio.google.com/app/assets/favicon.svg',
          companyRegistrationNumber: 'HTV-12345'
        }
      },
      { upsert: true, new: true, runValidators: true }
    );
    console.log('Super admin user ensured in database.');

    // --- Check if initial seeding of other data is needed by checking for another user ---
    const otherUserExists = await User.findOne({ email: 'candidate@example.com' });
    if (otherUserExists) {
        console.log('Database appears to be seeded with demo data. Skipping further seeding.');
        return;
    }
    
    console.log('Seeding additional demo data...');

    // --- Seed Candidate User ---
    const candidateEmail = 'candidate@example.com';
    const candidatePasswordHash = await hashPassword('password123');
    await User.create({
        name: 'Demo Candidate',
        email: candidateEmail,
        passwordHash: candidatePasswordHash,
        role: 'candidate',
        company: 'Unaffiliated'
    });
    console.log('Demo candidate user seeded.');

    // --- Seed Interview Templates ---
    const templates = [
        {
        jobTitle: 'Senior Frontend Developer',
        category: 'Software Engineering',
        experienceLevel: 'Senior',
        questions: [
            "Explain the difference between Signals and RxJS Observables in Angular.",
            "How would you optimize an Angular application for performance?",
            "Describe your experience with state management patterns in large-scale applications.",
            "What are some common security vulnerabilities in a web application and how do you prevent them?",
            "Discuss a challenging technical problem you solved in a previous role."
        ],
        type: 'technical',
        authorId: adminUser._id,
        authorName: adminUser.name,
        company: 'HussnainTechVertex Pvt Ltd.'
        },
        {
        jobTitle: 'UX/UI Designer',
        category: 'UX/UI Design',
        experienceLevel: 'Mid-Level',
        questions: [
            "Walk us through your design process from concept to final handoff.",
            "How do you incorporate user feedback into your designs?",
            "What is the difference between a design system and a style guide?",
            "Describe a project where you had to balance user needs with business goals.",
            "How do you ensure accessibility in your designs?"
        ],
        type: 'behavioral',
        authorId: adminUser._id,
        authorName: adminUser.name,
        company: 'HussnainTechVertex Pvt Ltd.'
        },
        {
        jobTitle: 'Junior Backend Developer',
        category: 'Software Engineering',
        experienceLevel: 'Entry-Level',
        questions: [
            "What is the difference between SQL and NoSQL databases?",
            "Explain the concept of RESTful APIs.",
            "What is middleware in the context of Express.js?",
            "How do you handle authentication in a web application?",
            "What is a Promise in JavaScript and why is it useful?"
        ],
        type: 'technical',
        authorId: adminUser._id,
        authorName: adminUser.name
        }
    ];

    await Interview.insertMany(templates);
    console.log(`${templates.length} interview templates seeded.`);
    console.log('Database seeding complete.');

  } catch (error) {
    console.error('Error seeding database:', error);
    throw error;
  }
};